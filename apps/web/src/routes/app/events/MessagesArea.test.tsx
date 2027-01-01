import { forgetCountdowns } from '@soirely/domain';
import { realtimeTopic } from '@soirely/api-client';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { Profiler, Suspense, use, type ProfilerOnRenderCallback } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter, parsePath, useLocation } from 'react-router';

import { api } from '../../../api.ts';
import { meshFor } from '../../../mesh.ts';
import { __setSessionState, type Session } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';
import { ONE_PANE } from '../../../phoneWidth.ts';
import { forgetConversations } from './assistantConversation.ts';
import { sharedDraftNow, takeWaiting, waitInMessages } from './messageDraftStore.ts';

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

function hubMessage(topic: string) {
  const listeners = [...hub.heard].filter(([topics]) => topics.split(' ').includes(topic));

  return listeners.length === 0
    ? undefined
    : (data: unknown) => {
        for (const [, onMessage] of listeners) onMessage(data);
      };
}

const IRE = membership({ id: 'org_1', name: 'Ìrè Events' });
let signedInTo = IRE;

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
    organisation: signedInTo,
    organisations: [signedInTo],
    organisationCountry: null,
    timezone: null,
    waitingFor: null,
  };

  __setSessionState({ status: 'signedIn', session });
}

async function previewOn(): Promise<void> {
  const button = screen.getByRole('button', { name: 'Preview' });
  await waitFor(() => expect(button.getAttribute('aria-disabled')).toBe('false'));
  fireEvent.click(button);
}

function writeMessage(field: HTMLElement, words: string): void {
  field.textContent = words;
  fireEvent.input(field);
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });
}

type Answer = (body: unknown) => Response | Promise<Response>;

const GUESTS = [
  { id: 'g_kwame', name: 'Kwame Mensah', flag: 'no_address', email: null, language: 'fr' },
  { id: 'g_ada', name: 'Ada Obi', flag: null, email: 'ada@example.test', language: 'en' },
];

const ADA_PREVIEW = {
  guest: {
    id: 'g_ada',
    name: 'Ada Obi',
    greetAs: 'Auntie Ada',
    language: 'en',
    languageFrom: 'host',
  },
  notices: [
    {
      channel: 'email',
      subject: 'Adaeze and Tunde: a message from Ìrè Events',
      text: 'Dear Auntie Ada,',
    },
  ],
};

const SENT = {
  id: 'm_1',
  subject: null,
  firstLine: 'Dinner starts at seven',
  message: 'Dinner starts at seven',
  audience: 'all',
  guestIds: [],
  channels: ['email'],
  sentBy: 'Folake Adeyemi',
  sentAt: '2030-11-10T19:42:00+01:00',
  reached: 1,
  people: 4,
  sending: false,
  deliveries: [
    {
      guestId: 'g_ada',
      name: 'Ada Obi',
      channel: 'email',
      state: 'delivered',
      reason: null,
      code: null,
      at: null,
      address: 'ada@example.test',
    },
    {
      guestId: 'g_bisi',
      name: 'Bisi Ade',
      channel: 'email',
      state: 'bounced',
      reason: null,
      code: '5.1.1',
      at: null,
      address: 'bisi@example.test',
    },
    {
      guestId: 'g_kwame',
      name: 'Kwame Mensah',
      channel: 'email',
      state: 'not_sent',
      reason: 'no_address',
      code: null,
      at: null,
      address: null,
    },
    {
      guestId: 'g_tunde',
      name: 'Tunde Bello',
      channel: 'sms',
      state: 'bounced',
      reason: 'number_not_in_use',
      code: '30005',
      at: null,
    },
  ],
};

/** A message for Later at 20:00 in Lagos (sc-3963). */
const SCHEDULED = {
  ...SENT,
  reached: 0,
  state: 'scheduled',
  goes: 'later',
  goesAt: '2030-11-15T19:00:00+00:00',
  sendsAt: null,
  wentAt: null,
  people: null,
  paused: false,
  tooLateAfterHours: 48,
  cancelledBy: null,
  reason: null,
  endedAt: null,
  version: 1,
};

type Condition = { type: string; groupId?: string | null };

const GROUPS = { grp_family: 'Family', grp_work: 'Work', grp_old: 'Old friends' } as const;

const PEOPLE = [
  {
    id: 'g_ada',
    name: 'Ada Obi',
    reply: 'coming',
    invited: true,
    group: 'grp_family',
    email: true,
    mobile: true,
  },
  {
    id: 'g_bisi',
    name: 'Bisi Ade',
    reply: null,
    invited: true,
    group: 'grp_family',
    email: true,
    mobile: false,
  },
  {
    id: 'g_kwame',
    name: 'Kwame Mensah',
    reply: null,
    invited: false,
    group: null,
    email: false,
    mobile: true,
  },
];

function shown(condition: Condition) {
  if (condition.type !== 'inGroup' || condition.groupId == null) return condition;
  const id = condition.groupId as keyof typeof GROUPS;

  return { ...condition, group: { name: GROUPS[id], deleted: id === 'grp_old' } };
}

function matched(conditions: Condition[]) {
  const fits = (person: (typeof PEOPLE)[number], condition: Condition): boolean => {
    switch (condition.type) {
      case 'coming':
        return person.reply === 'coming';
      case 'notReplied':
        return person.invited && person.reply == null;
      case 'hasMobile':
        return person.mobile;
      case 'hasEmail':
        return person.email;
      case 'inGroup':
        return condition.groupId !== 'grp_old' && person.group === condition.groupId;
      default:
        return false;
    }
  };
  const guests = PEOPLE.filter((person) => conditions.every((one) => fits(person, one))).map(
    ({ id, name, email, mobile }) => ({ id, name, email, mobile }),
  );

  return { count: guests.length, conditions: conditions.map(shown), guests };
}

const COMING_MOBILE = {
  id: 'a_cm',
  name: 'Coming, with a mobile',
  conditions: [{ type: 'coming' }, { type: 'hasMobile' }],
};

const BOOK = {
  audiences: [
    COMING_MOBILE,
    {
      id: 'a_school',
      name: 'School crowd',
      conditions: [shown({ type: 'inGroup', groupId: 'grp_old' })],
    },
  ],
  groups: [
    { id: 'grp_family', name: 'Family' },
    { id: 'grp_work', name: 'Work' },
  ],
};

/** A guest's line in an opened send's group: its channel and state in bold, the reason or time after them plain. */
function lineIn(group: string, bold: string): string | null | undefined {
  const word = within(screen.getByRole('region', { name: group })).getByText(bold);
  expect(word.tagName).toBe('STRONG');

  return word.parentElement?.textContent;
}

let router: ReturnType<typeof createMemoryRouter>;

type WaitForRoute = (pathname: string) => Promise<void> | undefined;

function RouteRenderGate({ waitForRoute }: { waitForRoute: WaitForRoute }) {
  const pending = waitForRoute(useLocation().pathname);
  if (pending != null) use(pending);
  return null;
}

function onMessages(
  answers: Record<string, Answer> = {},
  event: Record<string, unknown> = {},
  arriving: unknown = null,
  pathname = '/app/events/ev_1/messages',
  onRender?: ProfilerOnRenderCallback,
  waitForRoute?: WaitForRoute,
) {
  const sent: {
    line: string;
    body: unknown;
    ifMatch: string | null;
    idempotencyKey: string | null;
  }[] = [];
  signedIn();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    const headers = new Headers(init?.headers);
    sent.push({
      line,
      body,
      ifMatch: headers.get('If-Match'),
      idempotencyKey: headers.get('Idempotency-Key'),
    });
    const answer = answers[line];
    if (answer != null) return answer(body);
    if (line === 'GET /api/events/ev_1') return json({ event: { ...EVENT, ...event } });
    if (line === 'GET /api/events/ev_1/notices') return json({ items: [], guests: 0, name: null });
    if (line === 'GET /api/events/ev_1/messages') return json({ messages: [] });
    if (line === 'GET /api/events/ev_1/conversations')
      return json({ waiting: 0, notMatched: 0, conversations: [] });
    if (line === 'GET /api/events/ev_1/conversations/counts')
      return json({ waiting: 0, notMatched: 0 });
    if (line === 'GET /api/events/ev_1/messages/guests') return json({ guests: GUESTS });
    if (line === 'GET /api/events/ev_1/messages/audiences') return json(BOOK);
    if (line === 'POST /api/events/ev_1/messages/audience')
      return json(matched((body as { conditions: Condition[] }).conditions));
    if (/^GET \/api\/events\/ev_1\/messages\/m_[^/]+$/.test(line))
      return problem('service-unavailable', 503);

    return json({});
  });
  const testRoutes =
    waitForRoute == null
      ? routes
      : routes.map((route) => ({
          ...route,
          element: (
            <>
              <RouteRenderGate waitForRoute={waitForRoute} />
              {route.element}
            </>
          ),
        }));
  router = createMemoryRouter(testRoutes, {
    initialEntries: [{ ...parsePath(pathname), state: arriving }],
  });
  const provider = <RouterProvider router={router} />;
  const view = waitForRoute == null ? provider : <Suspense>{provider}</Suspense>;
  render(
    onRender == null ? (
      view
    ) : (
      <Profiler id="messages" onRender={onRender}>
        {view}
      </Profiler>
    ),
  );

  return sent;
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-28T12:00:00Z'));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  forgetCountdowns();
  signedInTo = IRE;
});

it.each(['Dinner starts at seven', ''])(
  'opens a single sent change with note %j',
  async (message) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2030-11-10T22:55:00Z'));
    const change = {
      ...SENT,
      kind: 'change',
      state: 'sent',
      message,
      sentAt: '2030-11-10T22:49:40Z',
      wentAt: '2030-11-10T22:50:00Z',
      changes: ['link'],
      changePreview: {
        title: 'Your new link: Amara’s wedding',
        guests: 1,
        items: [{ kind: 'link', guests: 1, line: 'Your old link no longer works.' }],
        openYourPage: 'Open your page',
      },
    };
    onMessages({
      'GET /api/events/ev_1/messages': () => json({ messages: [{ ...change, deliveries: 4 }] }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: change }),
    });

    const row = await screen.findByRole('button', { name: /Change · New link/ });
    expect(within(row).getByText('23:49')).toBeTruthy();
    fireEvent.click(row);

    const card = await screen.findByRole('log');
    expect(within(card).getByText('Your new link: Amara’s wedding')).toBeTruthy();
    expect(within(card).getByText('Your old link no longer works.')).toBeTruthy();
    expect(within(card).getByText('Open your page')).toBeTruthy();
    expect(within(card).queryByText('Message', { exact: true })).toBeNull();
    expect(within(card).queryByText('Each guest gets this in their own language.')).toBeNull();
    expect(card.firstElementChild?.textContent).toBe('Today');
    if (message === '') {
      expect(within(card).queryByText('On their page', { exact: true })).toBeNull();
    } else {
      const time = within(card).getByText('23:50', { selector: 'time' });
      expect(time.parentElement?.textContent).toBe('Folake Adeyemi · 23:50');
      expect(time.closest('.mg-meta')?.firstElementChild?.textContent).toBe('On their page');
    }
    expect(within(card).getByRole('button', { name: 'Who it reached' })).toBeTruthy();
  },
);

describe.each([
  ['es', 'correo electrónico y SMS'],
  ['pt', 'e-mail e SMS'],
] as const)('original change audience in %s', (locale, channelNames) => {
  it.each([
    [1, 1, false, 'one'],
    [1, 1, true, 'one'],
    [4, 4, false, 'other'],
    [4, 4, true, 'other'],
    [1, 0, false, 'one'],
    [1, 0, true, 'one'],
    [4, 1, true, 'other'],
  ] as const)(
    'uses the original change audience of %i with %i remaining and channels %s',
    async (people, followUpRecipients, toldByChannels, form) => {
      await act(() => i18next.changeLanguage(locale));

      try {
        const kind = people === 1 ? 'link' : 'startTime';
        const change = {
          ...SENT,
          kind: 'change',
          changes: [kind],
          changeAudience: {
            kind,
            mixed: false,
            name: people === 1 && followUpRecipients > 0 ? 'Ada Obi' : null,
            gone: followUpRecipients === 0,
          },
          channels: toldByChannels ? ['email', 'sms'] : [],
          people,
          followUpRecipients,
          noRecipientsLeft: followUpRecipients === 0,
        };
        onMessages({
          'GET /api/events/ev_1/messages': () =>
            json({ messages: [{ ...change, deliveries: followUpRecipients }] }),
          'GET /api/events/ev_1/messages/m_1': () => json({ message: change }),
        });
        const title = i18next.t('tellGuests.changeOne', {
          what: i18next.t(`tellGuests.item.${kind}`),
        });

        const row = await screen.findByRole('button', { name: (name) => name.includes(title) });
        const rowLine = row.querySelector('.desk-row-line')?.textContent?.split(' · ');
        expect(rowLine?.filter((part) => part.includes(channelNames))).toEqual(
          toldByChannels
            ? [`${form === 'one' ? 'aviso por' : 'avisados por'} ${channelNames}`]
            : [],
        );
        fireEvent.click(row);
        const heading = await screen.findByRole('heading', { level: 2, name: title });
        const page = toldByChannels
          ? i18next.t(`eventMessages.headToldBy_${form}`, { channels: channelNames })
          : i18next.t(`eventMessages.headOnTheirPage_${form}`);

        const [, ...delivery] = heading.nextElementSibling?.textContent?.split(' · ') ?? [];
        expect(delivery.join(' · ')).toBe(`${people} · ${page}`);
      } finally {
        await act(() => i18next.changeLanguage('en'));
      }
    },
  );
});

describe.each(['en', 'es', 'fr', 'pt'])('locked change follow-ups in %s', (locale) => {
  it.each([
    ['startTime', 'tellGuests.chipInvited', 1, false, null, false],
    ['calledOff', 'eventMessages.allGuests', 2, false, null, false],
    ['resumed', 'tellGuests.chipPaused', 2, false, null, false],
    ['tables', 'tellGuests.chipTables', 2, false, null, false],
    ['menu', 'tellGuests.chipMenu', 2, false, null, false],
    ['startTime', 'tellGuests.chipEach', 3, true, null, false],
    ['link', null, 1, false, 'Dr Ada Obi', false],
    ['startTime', 'tellGuests.chipInvited', 0, false, null, false],
    ['link', 'tellGuests.goneAudience', 0, false, null, true],
  ] as const)(
    'keeps the %s audience %s with %i original recipients left',
    async (kind, key, remaining, mixed, name, gone) => {
      await act(() => i18next.changeLanguage(locale));

      try {
        const changes = mixed ? [kind, 'menu'] : [kind];
        const change = {
          ...SENT,
          kind: 'change',
          state: 'sent',
          changes,
          changeAudience: { kind, mixed, name, gone },
          people: kind === 'link' ? 1 : 4,
          followUpRecipients: remaining,
          noRecipientsLeft: remaining === 0,
        };
        const requests = onMessages({
          'GET /api/events/ev_1/messages': () =>
            json({ messages: [{ ...change, deliveries: SENT.deliveries.length }] }),
          'GET /api/events/ev_1/messages/m_1': () => json({ message: change }),
          'POST /api/events/ev_1/messages/check': () =>
            json({ people: remaining, toldByEmail: remaining, cantBeTold: [] }),
        });
        const title = mixed
          ? i18next.t('tellGuests.changeMany', { count: changes.length })
          : i18next.t('tellGuests.changeOne', { what: i18next.t(`tellGuests.item.${kind}`) });
        const audience = key == null ? name : i18next.t(key);
        const words = remaining === 0 ? audience : `${audience}\u00a0·\u00a0${remaining}`;
        const send = i18next.t('eventMessages.send');
        const locked = () => {
          const chips = document.querySelectorAll('.mg-to-chip.is-locked');
          expect(chips).toHaveLength(1);
          expect(chips[0]?.tagName).toBe('SPAN');
          expect(chips[0]?.textContent).toBe(words);
          const row = chips[0]?.parentElement;
          expect(Array.from(row?.children ?? [], (child) => child.textContent)).toEqual([
            i18next.t('eventMessages.to'),
            words,
          ]);
        };

        fireEvent.click(
          await screen.findByRole('button', { name: (label) => label.includes(title) }),
        );
        const field = await screen.findByRole('textbox', {
          name: i18next.t('eventMessages.writeFollowUp'),
        });
        locked();

        if (remaining === 0) {
          const description = i18next.t('eventMessages.noRecipientsLeft');
          expect(field.hasAttribute('disabled')).toBe(true);
          expect(
            screen.getByRole('button', { name: send, description }).getAttribute('aria-disabled'),
          ).toBe('true');
          return;
        }

        const draft = 'Gates open at six';
        fireEvent.change(field, { target: { value: draft } });
        const message = await screen.findByRole('textbox', {
          name: i18next.t('eventMessages.message'),
        });
        locked();
        fireEvent.click(screen.getByRole('button', { name: send }));
        const check = await screen.findByRole('alertdialog');
        expect(
          within(check).getByRole('button', {
            name: i18next.t('eventMessages.sendTo', { count: remaining }),
          }),
        ).toBeTruthy();
        locked();
        fireEvent.click(
          within(check).getByRole('button', { name: i18next.t('eventMessages.changeIt') }),
        );
        expect(message.textContent).toBe(draft);
        locked();
        expect(
          requests.find(({ line }) => line === 'POST /api/events/ev_1/messages/check')?.body,
        ).toMatchObject({ follows: change.id });
      } finally {
        await act(() => i18next.changeLanguage('en'));
      }
    },
  );
});

it('keeps an unreached change in Needs you and opens the prepared notice above the hosts’ note', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2030-11-10T23:05:00Z'));
  const change = {
    ...SENT,
    state: 'sent',
    kind: 'change',
    changes: ['startTime', 'link', 'tables'],
    changeAudience: { kind: 'startTime', mixed: true, name: null },
    channels: ['email', 'sms'],
    message: 'Bring an umbrella.',
    changePreview: {
      title: 'Changed: Amara’s wedding',
      guests: 4,
      items: [
        { kind: 'startTime', guests: 4, line: 'The start time is now 17:30 (was 16:00).' },
        { kind: 'link', guests: 1, line: 'Your old link no longer works.', name: 'Dr. Ada Obi' },
        { kind: 'tables', guests: null, line: 'The table plan is ready.' },
      ],
      openYourPage: 'Open your page',
    },
  };
  const reached = { ...change, id: 'm_2', reached: 4 };
  onMessages({
    'GET /api/events/ev_1/messages': () =>
      json({ messages: [change, reached].map((row) => ({ ...row, deliveries: 4 })) }),
    'GET /api/events/ev_1/messages/m_1': () => json({ message: change }),
    'GET /api/events/ev_1/conversations': () =>
      json({
        waiting: 1,
        notMatched: 0,
        conversations: [
          {
            key: 'guest:g_1',
            kind: 'guest',
            guestId: 'g_1',
            name: 'Marta Silva',
            channel: 'email',
            firstLine: 'Can I bring a guest?',
            at: change.sentAt,
            section: 'needsYou',
            tag: null,
            done: null,
          },
        ],
      }),
  });

  const needsYou = await screen.findByRole('region', { name: 'Needs you' });
  expect(await within(needsYou).findByRole('heading', { name: 'Needs you · 2' })).toBeTruthy();
  expect(within(needsYou).getByRole('button', { name: /Marta Silva/ })).toBeTruthy();
  const row = within(needsYou).getByRole('button', { name: /Change · 3 changes/ });
  expect(within(row).getByText('Not reached · 3')).toBeTruthy();
  expect(row.textContent).toContain('To the guests affected by each change');
  const done = screen.getByRole('region', { name: 'Done' });
  expect(within(done).getByRole('button', { name: /Reached 4 of 4/ })).toBeTruthy();
  expect(within(done).queryByText(/Not reached/)).toBeNull();

  fireEvent.click(row);
  expect(await screen.findByText('Changed: Amara’s wedding')).toBeTruthy();
  expect(
    screen.getByText(
      'To the guests affected by each change · 4 · on their page · told by Email and SMS',
    ),
  ).toBeTruthy();
  const start = screen.getByText('The start time is now 17:30 (was 16:00).');
  expect(start.nextElementSibling?.textContent).toBe('4 guests affected');
  expect(screen.getByText('Open your page')).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Open your page' })).toBeNull();
  const link = screen.getByText('Your old link no longer works.');
  expect(link.nextElementSibling?.textContent).toBe('To Dr. Ada Obi');
  expect(link.parentElement?.previousElementSibling?.textContent).toContain(
    'The start time is now',
  );
  const tables = screen.getByText('The table plan is ready.');
  expect(tables.nextElementSibling?.textContent).toBe('Audience count unavailable');
  expect(screen.queryByText('Message', { exact: true })).toBeNull();
  expect(screen.queryByText('Each guest gets this in their own language.')).toBeNull();
  expect(screen.queryByText('Each guest’s own table is added under your message.')).toBeNull();
  expect(screen.getByRole('button', { name: 'Who it reached' })).toBeTruthy();
  expect(screen.queryByText(/seen by/iu)).toBeNull();
  expect(screen.getByText('Bring an umbrella.')).toBeTruthy();
  const log = screen.getByRole('log');
  expect(log.firstElementChild?.textContent).toBe('Sun, Nov 10');
  const time = within(log).getByText('19:42', { selector: 'time' });
  expect(time.parentElement?.textContent).toBe('Folake Adeyemi · 19:42');
});

it.each([
  { channels: ['email'], summary: 'told by Email' },
  { channels: ['sms'], summary: 'told by SMS' },
  { channels: ['email', 'sms'], summary: 'told by Email and SMS' },
  { channels: ['email', 'sms', 'whatsapp'], summary: 'told by Email, SMS and WhatsApp' },
  { channels: [], summary: '' },
])(
  'shows the same original notice channels in the row and header ($summary)',
  async ({ channels, summary }) => {
    const change = {
      ...SENT,
      kind: 'change',
      changes: ['startTime'],
      changeAudience: { kind: 'startTime', mixed: false, name: null },
      channels,
      people: 2,
    };
    onMessages({
      'GET /api/events/ev_1/messages': () => json({ messages: [{ ...change, deliveries: 2 }] }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: change }),
    });

    const title = 'Change · New start time';
    const audience = 'To invited guests, except those not coming';
    const row = await screen.findByRole('button', { name: /Change · New start time/ });
    const rowLine = row.querySelector('.desk-row-line')?.textContent?.split(' · ');
    expect(rowLine?.filter((part) => part.startsWith('told by '))).toEqual(
      summary ? [summary] : [],
    );
    expect(rowLine).not.toContain('');

    fireEvent.click(row);
    const heading = await screen.findByRole('heading', { level: 2, name: title });
    expect(heading.nextElementSibling?.textContent).toBe(
      [audience, 2, 'on their page', summary].filter(Boolean).join(' · '),
    );
  },
);

it('announces a banner send and focuses the Messages title while the banner reloads', async () => {
  const untold = {
    guests: 2,
    name: null,
    items: [{ kind: 'startTime', guests: 2, line: 'The start time is now 18:00.' }],
  };
  onMessages({
    'GET /api/events/ev_1/notices': () => json(untold),
    'POST /api/events/ev_1/notices': (body) =>
      json(
        (body as { confirm?: boolean }).confirm === true
          ? { allTold: false, id: 'sent' }
          : { ...untold, allTold: false, cantBeTold: [], toldByEmail: 2 },
      ),
  });

  const opener = await screen.findByRole('button', { name: 'Tell them' });
  opener.focus();
  fireEvent.click(opener);
  const dialog = await screen.findByRole('dialog', { name: 'Tell 2 guests?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Send' }));

  expect(await screen.findByText('Sending to 2 guests.')).toBeTruthy();
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 1, name: 'Messages' }),
    ),
  );
});

describe('Messages at a desk (sc-3942)', () => {
  it('says why Send refuses, every field at once, before asking the API', async () => {
    const sent = onMessages();

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Subject' }), {
      target: { value: 's'.repeat(151) },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText('Shorten the subject to 150 characters or fewer.')).toBeTruthy();
    expect(screen.getByText('Enter a message.')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Subject' }));
    expect(sent.some(({ line }) => line.startsWith('POST'))).toBe(false);
  });

  it('pins Waiting for credits under Automatic messages while anything waits, the queue in held order (sc-3932)', async () => {
    onMessages({
      'GET /api/events/ev_1/messages/waiting': () =>
        json({
          held: [
            {
              id: 'd_1',
              guestId: 'g_2',
              guestName: 'Chidi Okeke',
              channel: 'sms',
              messageId: null,
              automatic: 'reminders',
            },
            {
              id: 'd_2',
              guestId: 'g_1',
              guestName: 'Ana Pereira',
              channel: 'whatsapp',
              messageId: null,
              automatic: 'reminders',
            },
          ],
        }),
    });

    const row = await screen.findByRole('button', {
      name: 'Waiting for credits, SMS · 1, WhatsApp · 1',
    });
    fireEvent.click(row);

    const heading = await screen.findByRole('heading', { name: 'Waiting for credits' });
    const bell = within(heading.closest('header')!).getByRole('button', {
      name: /^Notifications/u,
    });
    expect(bell.closest('.mg-head-acts')).not.toBeNull();
    expect(screen.getByText('In the order they were held.')).toBeTruthy();
    const queue = screen.getByRole('list', { name: 'Waiting for credits' });
    expect(
      within(queue)
        .getAllByRole('listitem')
        .map((one) => one.textContent),
    ).toEqual([expect.stringContaining('Chidi Okeke'), expect.stringContaining('Ana Pereira')]);
    expect(queue.textContent).toContain('SMS · Automatic · Reminders to answer');
  });

  it('names the cue’s owner and the cue for a text before a cue, in the count with the rest (sc-201663)', async () => {
    onMessages({
      'GET /api/events/ev_1/messages/waiting': () =>
        json({
          held: [
            {
              id: 'd_1',
              guestId: null,
              guestName: 'Kemi Adebayo',
              channel: 'sms',
              messageId: null,
              automatic: null,
              cue: 'Speeches',
            },
          ],
        }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Waiting for credits, SMS · 1' }));

    const queue = await screen.findByRole('list', { name: 'Waiting for credits' });
    const row = within(queue).getByRole('listitem');
    expect(row.querySelector('.mg-person-name')?.textContent).toBe('Kemi Adebayo');
    expect(row.querySelector('.mg-held-line')?.textContent).toBe('SMS · Speeches');
  });

  it('draws no Waiting for credits row while nothing waits (sc-3932)', async () => {
    onMessages();

    expect(await screen.findByRole('button', { name: 'New' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Waiting for credits/ })).toBeNull();
  });

  it('counts every guest on the waiting composer’s To', async () => {
    onMessages();

    expect(await screen.findByRole('button', { name: 'All guests · 2' })).toBeTruthy();
  });

  it('counts nobody on the waiting composer’s To when the guests fail to load', async () => {
    const sent = onMessages({
      'GET /api/events/ev_1/messages/guests': () => new Response(null, { status: 500 }),
    });

    await waitFor(() =>
      expect(sent.some(({ line }) => line === 'GET /api/events/ev_1/messages/guests')).toBe(true),
    );
    expect(await screen.findByRole('button', { name: 'All guests' })).toBeTruthy();
  });

  it.each([
    [1, false],
    [0, false],
    [1, true],
    [0, true],
  ])(
    'shows the live follow-up audience when %i remain (cancel a countdown: %s)',
    async (remaining, cancel) => {
      const first = {
        ...SENT,
        state: 'sent',
        follows: null,
      };
      const beforeCancel = remaining + 1;
      let recipients = cancel ? beforeCancel : remaining;
      const message = () => ({
        ...first,
        followUpRecipients: recipients,
        noRecipientsLeft: recipients === 0,
        deliveries: SENT.deliveries.slice(0, recipients),
        reached: recipients,
      });
      const follow = {
        ...first,
        id: 'm_2',
        firstLine: 'Gates open at six',
        message: 'Gates open at six',
        state: 'countdown',
        goes: 'countdown',
        sendsAt: new Date(Date.now() + 10_000).toISOString(),
        reached: 0,
        people: beforeCancel,
        deliveries: [],
        follows: first.id,
      };
      const requests = onMessages({
        'GET /api/events/ev_1/messages': () => {
          const { message: _body, deliveries, ...summary } = message();
          return json({ messages: [{ ...summary, deliveries: deliveries.length }] });
        },
        'GET /api/events/ev_1/messages/m_1': () => json({ message: message() }),
        'GET /api/events/ev_1/messages/m_2': () => json({ message: follow }),
        'POST /api/events/ev_1/messages/check': () =>
          json({ people: beforeCancel, toldByEmail: beforeCancel, cantBeTold: [] }),
        'POST /api/events/ev_1/messages': () =>
          json({ id: follow.id, queued: {}, notSent: {}, goesAt: null }, 202),
        'DELETE /api/events/ev_1/messages/m_2/countdown': () => {
          recipients = remaining;
          return new Response(null, { status: 204 });
        },
      });

      fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
      const mini = await screen.findByRole('textbox', { name: 'Write a follow-up' });
      if (cancel) {
        fireEvent.change(mini, { target: { value: 'G' } });
        writeMessage(await screen.findByRole('textbox', { name: 'Message' }), follow.message);
        fireEvent.click(screen.getByRole('button', { name: 'Send' }));
        fireEvent.click(
          within(await screen.findByRole('alertdialog')).getByRole('button', {
            name: beforeCancel === 1 ? 'Send to 1 person' : 'Send to 2 people',
          }),
        );
        fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
      }
      if (remaining === 0) {
        const description = 'No recipients remain on the guest list';
        const field = await screen.findByRole('textbox', {
          name: 'Write a follow-up',
          description,
        });
        const send = screen.getByRole('button', { name: 'Send', description });
        expect(field.hasAttribute('disabled')).toBe(true);
        expect(send.getAttribute('aria-disabled')).toBe('true');
        expect((field as HTMLInputElement).value).toBe(cancel ? follow.message : '');
        fireEvent.click(send);
        expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull();
        expect(
          requests.filter(({ line }) => line === 'POST /api/events/ev_1/messages'),
        ).toHaveLength(cancel ? 1 : 0);
      } else {
        if (cancel) {
          const field = await screen.findByRole('textbox', { name: 'Message' });
          expect(field.textContent).toBe(follow.message);
          expect(screen.queryByRole('textbox', { name: 'Write a follow-up' })).toBeNull();
        } else {
          expect(mini.hasAttribute('disabled')).toBe(false);
        }
        expect(await screen.findByText('Reached 1 of 1')).toBeTruthy();
        expect(
          screen.getByText(
            'A follow-up goes to the same 1 guest, under the first message on their page.',
          ),
        ).toBeTruthy();
      }
    },
  );

  it.each([
    ['check', 'on the refusal'],
    ['check', 'on the conversation row'],
    ['send', 'on the refusal'],
    ['send', 'on the conversation row'],
    ['send', 'on Automatic messages'],
    ['send', 'in another composer'],
  ])('reopens the draft after a refused %s with focus %s', async (stage, focusAt) => {
    const first = { ...SENT, follows: null };
    let followUpRecipients = 1;
    const detail = 'Já não há ninguém a quem enviar a mensagem de seguimento.';
    const refusal = () => {
      followUpRecipients = 0;
      return json(
        {
          type: 'https://soirely.com/errors/conflict',
          status: 409,
          title: 'Conflict',
          reason: 'no_follow_up_recipients',
          detail,
        },
        409,
      );
    };
    const requests = onMessages({
      'GET /api/events/ev_1/messages': () => {
        const { message: _body, deliveries, ...summary } = first;
        return json({ messages: [{ ...summary, deliveries: deliveries.length }] });
      },
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: { ...first, followUpRecipients } }),
      'GET /api/events/ev_1/conversations': () =>
        json({
          waiting: followUpRecipients,
          notMatched: 0,
          conversations: [
            {
              key: 'message:m_1',
              kind: 'message',
              messageId: 'm_1',
              at: first.sentAt,
              section: followUpRecipients === 0 ? 'done' : 'needsYou',
              tag: followUpRecipients === 0 ? null : 'notReached',
              notReached: followUpRecipients,
              done: null,
            },
          ],
        }),
      'POST /api/events/ev_1/messages/check': () =>
        stage === 'check' ? refusal() : json({ people: 1, toldByEmail: 1, cantBeTold: [] }),
      'POST /api/events/ev_1/messages': refusal,
    });

    const rowName = /Dinner starts at seven/;
    const needsYou = await screen.findByRole('region', { name: 'Needs you' });
    const conversation = within(needsYou).getByRole('button', { name: rowName });
    fireEvent.click(conversation);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Write a follow-up' }), {
      target: { value: 'P' },
    });
    const draft = 'Parking is behind the hall.\nUse the west gate.';
    writeMessage(await screen.findByRole('textbox', { name: 'Message' }), draft);
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    if (stage === 'send') {
      fireEvent.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: 'Send to 1 person',
        }),
      );
    }

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(detail);
    expect(document.activeElement).toBe(alert);
    const description = 'No recipients remain on the guest list';
    const field = screen.getByRole('textbox', { name: 'Write a follow-up', description });
    expect(field.hasAttribute('disabled')).toBe(true);
    expect((field as HTMLTextAreaElement).value).toBe(draft);
    expect(
      screen.getByRole('button', { name: 'Send', description }).getAttribute('aria-disabled'),
    ).toBe('true');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(requests.filter(({ line }) => line === 'POST /api/events/ev_1/messages')).toHaveLength(
      stage === 'send' ? 1 : 0,
    );

    const done = await screen.findByRole('region', { name: 'Done' });
    const refusedRow = within(done).getByRole('button', { name: rowName });
    const automatic = screen.getByRole('link', { name: /Automatic messages/ });
    if (focusAt === 'on the conversation row') refusedRow.focus();
    if (focusAt === 'on Automatic messages') automatic.focus();
    if (focusAt === 'in another composer') {
      fireEvent.click(screen.getByRole('button', { name: 'New' }));
      const subject = await screen.findByRole('textbox', { name: /Subject/ });
      await waitFor(() => expect(document.activeElement).toBe(subject));
    }
    followUpRecipients = 1;
    act(() => hubMessage(realtimeTopic('EventMessages', 'ev_1'))?.({}));
    const restoredSection = await screen.findByRole('region', { name: 'Needs you' });
    const restoredRow = within(restoredSection).getByRole('button', { name: rowName });
    if (focusAt === 'in another composer') fireEvent.click(restoredRow);

    const restored = await screen.findByRole('textbox', {
      name: 'Message',
      description: 'A follow-up goes to the same 1 guest, under the first message on their page.',
    });
    expect(restored.getAttribute('contenteditable')).toBe('true');
    expect(restored.textContent).toBe(draft);
    const send = screen.getByRole('button', { name: 'Send' });
    expect(send.hasAttribute('disabled')).toBe(false);
    expect(send.getAttribute('aria-disabled')).not.toBe('true');
    expect(screen.queryByText(detail)).toBeNull();
    expect(screen.queryByText(description)).toBeNull();
    if (focusAt === 'on the conversation row') expect(document.activeElement).toBe(restoredRow);
    if (focusAt === 'on Automatic messages') expect(document.activeElement).toBe(automatic);
    if (focusAt === 'in another composer') expect(document.activeElement).not.toBe(restored);
    if (focusAt === 'on the refusal') {
      expect(document.activeElement).toBe(restored);
      const caret = window.getSelection()?.getRangeAt(0);
      expect(caret?.collapsed).toBe(true);
      expect(caret?.startContainer).toBe(restored);
      expect(caret?.startOffset).toBe(restored.childNodes.length);
    }
  });

  it('threads a follow-up under its message, and writes the next one into the same conversation', async () => {
    const FOLLOW = {
      ...SENT,
      id: 'm_2',
      firstLine: 'Parking is behind the hall',
      message: 'Parking is behind the hall',
      sentAt: '2030-11-10T20:05:00+01:00',
      audience: 'chosen',
      sending: true,
      deliveries: [{ ...SENT.deliveries[0], state: 'queued' }],
      follows: 'm_1' as string | null,
    };
    const row = ({ message: _body, deliveries, ...summary }: typeof FOLLOW) => ({
      ...summary,
      deliveries: deliveries.length,
    });
    const sent = onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [row(FOLLOW), row({ ...FOLLOW, ...SENT, follows: null })] }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...SENT, follows: null } }),
      'GET /api/events/ev_1/messages/m_2': () => json({ message: FOLLOW }),
      'POST /api/events/ev_1/messages/check': () =>
        json({ people: 3, toldByEmail: 2, cantBeTold: [], rates: 'sealed' }),
      'POST /api/events/ev_1/messages': () =>
        json({ id: 'm_3', queued: { email: 2 }, notSent: { email: 1 } }, 202),
    });

    const rows = await screen.findAllByRole('button', { name: /Dinner starts at seven/ });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.getAttribute('aria-label')).toMatch(
      /^Dinner starts at seven, Follow-up · To all guests · /,
    );

    fireEvent.click(rows[0] as HTMLElement);
    expect(await screen.findByText('Parking is behind the hall')).toBeTruthy();
    expect(screen.getAllByText('Dinner starts at seven').length).toBeGreaterThan(0);

    const field = screen.getByRole('textbox', { name: 'Write a follow-up' });
    const followLine = /^A follow-up goes to the same \d+ guests?, under the first message/;
    expect(screen.getAllByText(followLine)).toHaveLength(2);
    expect(screen.queryByText('To')).toBeNull();
    fireEvent.focus(field);
    expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull();

    fireEvent.change(field, { target: { value: 'G' } });
    const body = await screen.findByRole('textbox', { name: 'Message' });
    expect(body.textContent).toBe('G');
    expect(screen.queryByRole('textbox', { name: 'Subject' })).toBeNull();
    expect(screen.queryByRole('button', { name: /All guests/ })).toBeNull();
    expect(screen.getByText('Parking is behind the hall')).toBeTruthy();
    expect(screen.getAllByText(followLine)).toHaveLength(2);

    writeMessage(body, 'Gates open at six');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 3 people',
      }),
    );

    await waitFor(() =>
      expect(sent.find(({ line }) => line === 'POST /api/events/ev_1/messages')?.body).toEqual({
        audience: 'all',
        subject: null,
        message: 'Gates open at six',
        follows: 'm_1',
        channels: ['email'],
        rates: 'sealed',
        goes: 'countdown',
        pressedAt: expect.any(String),
      }),
    );
    expect(sent.find(({ line }) => line === 'POST /api/events/ev_1/messages/check')?.body).toEqual({
      audience: 'all',
      follows: 'm_1',
      channels: ['email'],
    });
  });

  it('reads a long conversation two messages at a time, so a countdown’s start and its Cancel never queue behind it (sc-134137)', async () => {
    const follows = ['m_2', 'm_3', 'm_4', 'm_5', 'm_6', 'm_7'].map((id, at) => ({
      ...SENT,
      id,
      firstLine: `Note ${at + 2}`,
      message: `Note ${at + 2}`,
      sentAt: `2030-11-10T20:0${at + 1}:00+01:00`,
      follows: 'm_1' as string | null,
    }));
    const row = ({ message: _body, deliveries, ...summary }: (typeof follows)[number]) => ({
      ...summary,
      deliveries: deliveries.length,
    });
    let out = 0;
    let most = 0;
    const held = (message: unknown) => async () => {
      out += 1;
      most = Math.max(most, out);
      await new Promise((resolve) => setTimeout(resolve, 5));
      out -= 1;

      return json({ message });
    };
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({
          messages: [...follows.map(row), row({ ...follows[0]!, ...SENT, follows: null })],
        }),
      'GET /api/events/ev_1/messages/m_1': held({ ...SENT, follows: null }),
      ...Object.fromEntries(
        follows.map((one) => [`GET /api/events/ev_1/messages/${one.id}`, held(one)]),
      ),
    });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    await waitFor(() =>
      expect(
        ['Note 2', 'Note 3', 'Note 4', 'Note 5', 'Note 6'].map(
          (one) => screen.queryByText(one) != null,
        ),
      ).toEqual([true, true, true, true, true]),
    );
    expect(most).toBe(2);
  });

  it('reads a conversation again with the message just sent first, then the newest first (sc-134137)', async () => {
    const FOLLOWS = ['m_2', 'm_3', 'm_4'].map((id, at) => ({
      ...SENT,
      id,
      firstLine: `Note ${at + 2}`,
      message: `Note ${at + 2}`,
      sentAt: `2030-11-10T20:0${at + 1}:00+01:00`,
      follows: 'm_1' as string | null,
    }));
    const FOLLOW = {
      ...SENT,
      id: 'm_5',
      firstLine: 'Gates open at six',
      message: 'Gates open at six',
      state: 'countdown',
      goes: 'countdown',
      sendsAt: new Date(Date.now() + 20_000).toISOString(),
      reached: 0,
      deliveries: [],
      follows: 'm_1',
    };
    const row = ({ message: _body, deliveries, ...summary }: Record<string, unknown>) => ({
      ...summary,
      deliveries: Array.isArray(deliveries) ? deliveries.length : 0,
    });
    let followed = false;
    const sent = onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({
          messages: [
            ...(followed ? [row(FOLLOW)] : []),
            ...FOLLOWS.map(row).reverse(),
            row({ ...SENT, follows: null }),
          ],
        }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...SENT, follows: null } }),
      ...Object.fromEntries(
        FOLLOWS.map((one) => [
          `GET /api/events/ev_1/messages/${one.id}`,
          () => json({ message: one }),
        ]),
      ),
      'GET /api/events/ev_1/messages/m_5': () => json({ message: FOLLOW }),
      'POST /api/events/ev_1/messages/check': () =>
        json({ people: 3, toldByEmail: 2, cantBeTold: [] }),
      'POST /api/events/ev_1/messages': () => {
        followed = true;
        return json({ id: 'm_5', queued: {}, notSent: {}, goesAt: null }, 202);
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    expect(await screen.findByText('Note 4')).toBeTruthy();
    fireEvent.change(await screen.findByRole('textbox', { name: 'Write a follow-up' }), {
      target: { value: 'G' },
    });
    writeMessage(await screen.findByRole('textbox', { name: 'Message' }), 'Gates open at six');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 3 people',
      }),
    );
    await screen.findByRole('button', { name: 'Cancel' });

    const posted = sent.findIndex(({ line }) => line === 'POST /api/events/ev_1/messages');
    await waitFor(() => {
      const reads = sent
        .slice(posted + 1)
        .map(({ line }) => /^GET \/api\/events\/ev_1\/messages\/(m_\d)$/.exec(line)?.[1])
        .filter((id) => id != null);
      expect([...new Set(reads)]).toEqual(['m_5', 'm_4', 'm_3', 'm_2', 'm_1']);
    });
  });

  it('keeps a follow-up’s countdown and Cancel when the browser goes offline with its read on the way (sc-134137)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const sendsAt = new Date(Date.now() + 20_000).toISOString();
    const FOLLOW = {
      ...SENT,
      id: 'm_2',
      firstLine: 'Gates open at six',
      message: 'Gates open at six',
      state: 'countdown',
      goes: 'countdown',
      sendsAt,
      reached: 0,
      deliveries: [],
      follows: 'm_1',
    };
    const row = ({ message: _body, deliveries, ...summary }: Record<string, unknown>) => ({
      ...summary,
      deliveries: Array.isArray(deliveries) ? deliveries.length : 0,
    });
    let followed = false;
    let reads = 0;
    const lost: (() => void)[] = [];
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({
          messages: followed
            ? [row(FOLLOW), row({ ...SENT, follows: null })]
            : [row({ ...SENT, follows: null })],
        }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...SENT, follows: null } }),
      'GET /api/events/ev_1/messages/m_2': () =>
        reads++ === 0
          ? json({ message: FOLLOW })
          : new Promise<Response>((_, reject) => {
              lost.push(() => reject(new TypeError('offline')));
            }),
      'POST /api/events/ev_1/messages/check': () =>
        json({ people: 3, toldByEmail: 2, cantBeTold: [] }),
      'POST /api/events/ev_1/messages': () => {
        followed = true;
        return json({ id: 'm_2', queued: {}, notSent: {}, goesAt: null }, 202);
      },
      'DELETE /api/events/ev_1/messages/m_2/countdown': () => new Response(null, { status: 204 }),
    });
    const selected = () =>
      screen
        .getByRole('button', { name: /^Dinner starts at seven, / })
        .getAttribute('aria-current');
    const conversation = () => screen.getByRole('log', { name: 'Dinner starts at seven' });
    const stays = () => {
      expect(screen.getByRole('heading', { name: 'Dinner starts at seven' })).toBeTruthy();
      expect(within(conversation()).getByText('Dinner starts at seven')).toBeTruthy();
      expect(selected()).toBe('true');
    };

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Write a follow-up' }), {
      target: { value: 'G' },
    });

    const body = await screen.findByRole('textbox', { name: 'Message' });
    expect(body.textContent).toBe('G');
    await waitFor(() => expect(document.activeElement).toBe(body));
    stays();
    expect(
      screen.getByText(/^A follow-up goes to the same 4 guests, under the first message/),
    ).toBeTruthy();

    writeMessage(body, 'Gates open at six');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    const check = await screen.findByRole('alertdialog');
    expect(conversation().contains(check)).toBe(true);
    stays();

    fireEvent.click(within(check).getByRole('button', { name: 'Send to 3 people' }));
    await screen.findByRole('button', { name: 'Cancel' });
    expect(await within(conversation()).findByText('Gates open at six')).toBeTruthy();
    vi.setTimerTickMode('manual');
    stays();

    vi.mocked(globalThis.fetch).mockImplementation(() => Promise.reject(new TypeError('offline')));
    act(() => {
      window.dispatchEvent(new Event('offline'));
      lost.forEach((reject) => reject());
    });
    await act(() => vi.advanceTimersByTimeAsync(2_500));
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeNull();
    expect(document.querySelector('.mg-countdown-words')?.textContent).toBe('Sending in 8…');
  });

  it('keeps the conversation and its row selected while a follow-up is written, checked, counted down and cancelled (sc-131925)', async () => {
    const sendsAt = new Date(Date.now() + 10_000).toISOString();
    const FOLLOW = {
      ...SENT,
      id: 'm_2',
      firstLine: 'Gates open at six',
      message: 'Gates open at six',
      state: 'countdown',
      goes: 'countdown',
      sendsAt,
      reached: 0,
      deliveries: [],
      follows: 'm_1',
    };
    const row = ({ message: _body, deliveries, ...summary }: Record<string, unknown>) => ({
      ...summary,
      deliveries: Array.isArray(deliveries) ? deliveries.length : 0,
    });
    let followed = false;
    const sent = onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({
          messages: followed
            ? [row(FOLLOW), row({ ...SENT, follows: null })]
            : [row({ ...SENT, follows: null })],
        }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...SENT, follows: null } }),
      'GET /api/events/ev_1/messages/m_2': () => json({ message: FOLLOW }),
      'POST /api/events/ev_1/messages/check': () =>
        json({ people: 3, toldByEmail: 2, cantBeTold: [] }),
      'POST /api/events/ev_1/messages': () => {
        followed = true;
        return json({ id: 'm_2', queued: {}, notSent: {}, goesAt: null }, 202);
      },
      'DELETE /api/events/ev_1/messages/m_2/countdown': () => new Response(null, { status: 204 }),
    });
    const selected = () =>
      screen
        .getByRole('button', { name: /^Dinner starts at seven, / })
        .getAttribute('aria-current');
    const conversation = () => screen.getByRole('log', { name: 'Dinner starts at seven' });
    const stays = () => {
      expect(screen.getByRole('heading', { name: 'Dinner starts at seven' })).toBeTruthy();
      expect(within(conversation()).getByText('Dinner starts at seven')).toBeTruthy();
      expect(selected()).toBe('true');
    };

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Write a follow-up' }), {
      target: { value: 'G' },
    });

    const body = await screen.findByRole('textbox', { name: 'Message' });
    expect(body.textContent).toBe('G');
    await waitFor(() => expect(document.activeElement).toBe(body));
    stays();
    expect(
      screen.getByText(/^A follow-up goes to the same 4 guests, under the first message/),
    ).toBeTruthy();

    writeMessage(body, 'Gates open at six');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    const check = await screen.findByRole('alertdialog');
    expect(conversation().contains(check)).toBe(true);
    stays();

    fireEvent.click(within(check).getByRole('button', { name: 'Send to 3 people' }));
    const cancel = await screen.findByRole('button', { name: 'Cancel' });
    expect(await within(conversation()).findByText('Gates open at six')).toBeTruthy();
    stays();

    fireEvent.click(cancel);
    expect(
      await screen.findByText('Cancelled. Nothing was sent; your message is back in the box.'),
    ).toBeTruthy();
    expect(sent.some(({ line }) => line === 'DELETE /api/events/ev_1/messages/m_2/countdown')).toBe(
      true,
    );
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe('Gates open at six');
    expect(screen.queryByRole('textbox', { name: 'Subject' })).toBeNull();
    stays();
  });

  it('counts a follow-up down in its conversation before the list has it (sc-131925)', async () => {
    const FOLLOW = {
      ...SENT,
      id: 'm_2',
      firstLine: 'Gates open at six',
      message: 'Gates open at six',
      state: 'countdown',
      goes: 'countdown',
      sendsAt: new Date(Date.now() + 10_000).toISOString(),
      reached: 0,
      deliveries: [],
      follows: 'm_1',
    };
    const { message: _body, deliveries, ...summary } = { ...SENT, follows: null };
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...summary, deliveries: deliveries.length }] }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...SENT, follows: null } }),
      'GET /api/events/ev_1/messages/m_2': () => json({ message: FOLLOW }),
      'POST /api/events/ev_1/messages/check': () =>
        json({ people: 3, toldByEmail: 2, cantBeTold: [] }),
      'POST /api/events/ev_1/messages': () =>
        json({ id: 'm_2', queued: {}, notSent: {}, goesAt: null }, 202),
    });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Write a follow-up' }), {
      target: { value: 'G' },
    });
    writeMessage(await screen.findByRole('textbox', { name: 'Message' }), 'Gates open at six');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 3 people',
      }),
    );

    const conversation = screen.getByRole('log', { name: 'Dinner starts at seven' });
    expect(await within(conversation).findByText('Gates open at six')).toBeTruthy();
    expect(within(conversation).getByRole('button', { name: 'Cancel' })).toBeTruthy();
  });

  it('shows a follow-up’s countdown and reports it from the send’s answer, with no read of it in between (lead’s #171746 on sc-134137)', async () => {
    const FOLLOW = {
      ...SENT,
      id: 'm_2',
      firstLine: 'Gates open at six',
      message: 'Gates open at six',
      state: 'countdown',
      goes: 'countdown',
      sendsAt: new Date(Date.now() + 20_000).toISOString(),
      countdownShownAt: null,
      reached: 0,
      deliveries: [],
      follows: 'm_1',
    };
    const { message: _body, deliveries, ...summary } = { ...SENT, follows: null };
    const sent = onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...summary, deliveries: deliveries.length }] }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...SENT, follows: null } }),
      'GET /api/events/ev_1/messages/m_2': () => new Promise<Response>(() => undefined),
      'POST /api/events/ev_1/messages/check': () =>
        json({ people: 3, toldByEmail: 2, cantBeTold: [] }),
      'POST /api/events/ev_1/messages': () =>
        json({ id: 'm_2', queued: {}, notSent: {}, goesAt: FOLLOW.sendsAt, message: FOLLOW }, 202),
      'POST /api/events/ev_1/messages/m_2/countdown': () => json({ sendsAt: FOLLOW.sendsAt }),
    });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Write a follow-up' }), {
      target: { value: 'G' },
    });
    writeMessage(await screen.findByRole('textbox', { name: 'Message' }), 'Gates open at six');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 3 people',
      }),
    );

    const conversation = screen.getByRole('log', { name: 'Dinner starts at seven' });
    expect(await within(conversation).findByText('Sending in 10…')).toBeTruthy();
    expect(within(conversation).getByRole('button', { name: 'Cancel' })).toBeTruthy();
    await waitFor(() =>
      expect(sent.map(({ line }) => line)).toContain(
        'POST /api/events/ev_1/messages/m_2/countdown',
      ),
    );
  });

  it.each([
    ['first', 0, 'm_2', 'm_3', 'Gates open at six'],
    ['second', 1, 'm_3', 'm_2', 'Parking is round the back'],
  ])(
    'keeps each follow-up still counting its own countdown and Cancel, and cancelling the %s leaves the other running in its open conversation (lead’s #171748, #171960 on sc-134137)',
    async (_which, at, gone, left, words) => {
      const counting = (id: string, words: string, inMs: number) => ({
        ...SENT,
        id,
        firstLine: words,
        message: words,
        state: 'countdown',
        goes: 'countdown',
        sendsAt: new Date(Date.now() + inMs).toISOString(),
        countdownShownAt: new Date().toISOString(),
        reached: 0,
        deliveries: [],
        follows: 'm_1',
      });
      const SECOND = counting('m_2', 'Gates open at six', 6_000);
      const THIRD = counting('m_3', 'Parking is round the back', 9_000);
      const { message: _body, deliveries, ...summary } = { ...SENT, follows: null };
      const row = ({ message: _m, deliveries: _d, ...rest }: typeof SECOND) => ({
        ...rest,
        deliveries: 0,
      });
      const sent = onMessages({
        'GET /api/events/ev_1/messages': () =>
          json({
            messages: [row(THIRD), row(SECOND), { ...summary, deliveries: deliveries.length }],
          }),
        'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...SENT, follows: null } }),
        'GET /api/events/ev_1/messages/m_2': () => json({ message: SECOND }),
        'GET /api/events/ev_1/messages/m_3': () => json({ message: THIRD }),
        'POST /api/events/ev_1/messages/m_2/countdown': () => json({ sendsAt: SECOND.sendsAt }),
        'POST /api/events/ev_1/messages/m_3/countdown': () => json({ sendsAt: THIRD.sendsAt }),
        'DELETE /api/events/ev_1/messages/m_2/countdown': () => new Response(null, { status: 204 }),
        'DELETE /api/events/ev_1/messages/m_3/countdown': () => new Response(null, { status: 204 }),
      });

      fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
      const conversation = await screen.findByRole('log', { name: 'Dinner starts at seven' });
      await within(conversation).findByText('Parking is round the back');
      const cancels = await within(conversation).findAllByRole('button', { name: 'Cancel' });
      expect(cancels).toHaveLength(2);
      expect(conversation.querySelectorAll('[data-focus="cancel"]')).toHaveLength(1);

      fireEvent.click(cancels[at] as HTMLElement);

      await waitFor(() =>
        expect(sent.map(({ line }) => line)).toContain(
          `DELETE /api/events/ev_1/messages/${gone}/countdown`,
        ),
      );
      await screen.findByText('Cancelled. Nothing was sent; your message is back in the box.');
      expect(sent.map(({ line }) => line)).not.toContain(
        `DELETE /api/events/ev_1/messages/${left}/countdown`,
      );
      const open = screen.getByRole('log', { name: 'Dinner starts at seven' });
      expect(within(open).getAllByRole('button', { name: 'Cancel' })).toHaveLength(1);
      expect(screen.queryByRole('heading', { name: 'New message' })).toBeNull();
      expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(words);

      fireEvent.click(within(open).getByRole('button', { name: 'Cancel' }));

      const other = left === 'm_2' ? 'Gates open at six' : 'Parking is round the back';
      await waitFor(() =>
        expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(
          `${other}\n\n${words}`,
        ),
      );
      expect(
        screen.getByText('Cancelled. Nothing was sent; your message is back in the box.'),
      ).toBeTruthy();
    },
  );

  it.each([
    ['words in the same follow-up', 'Parking', 'Gates open at six\n\nParking'],
    ['only spaces and blank lines', '  \n\n ', 'Gates open at six'],
  ])('restores a cancelled follow-up when the box holds %s', async (_what, typed, box) => {
    let answerCancel: ((response: Response) => void) | undefined;
    const SECOND = {
      ...SENT,
      id: 'm_2',
      firstLine: 'Gates open at six',
      message: 'Gates open at six',
      state: 'countdown',
      goes: 'countdown',
      sendsAt: new Date(Date.now() + 9_000).toISOString(),
      countdownShownAt: new Date().toISOString(),
      reached: 0,
      deliveries: [],
      follows: 'm_1',
    };
    const { message: _body, deliveries, ...summary } = { ...SENT, follows: null };
    const { message: _m, deliveries: _d, ...second } = SECOND;
    const sent = onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({
          messages: [
            { ...second, deliveries: 0 },
            { ...summary, deliveries: deliveries.length },
          ],
        }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...SENT, follows: null } }),
      'GET /api/events/ev_1/messages/m_2': () => json({ message: SECOND }),
      'POST /api/events/ev_1/messages/m_2/countdown': () => json({ sendsAt: SECOND.sendsAt }),
      'DELETE /api/events/ev_1/messages/m_2/countdown': () =>
        new Promise<Response>((resolve) => {
          answerCancel = resolve;
        }),
    });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    const conversation = await screen.findByRole('log', { name: 'Dinner starts at seven' });
    const cancel = await within(conversation).findByRole('button', { name: 'Cancel' });
    fireEvent.change(await screen.findByRole('textbox', { name: 'Write a follow-up' }), {
      target: { value: 'P' },
    });
    writeMessage(await screen.findByRole('textbox', { name: 'Message' }), typed);
    fireEvent.click(cancel);

    await waitFor(() =>
      expect(sent.map(({ line }) => line)).toContain(
        'DELETE /api/events/ev_1/messages/m_2/countdown',
      ),
    );
    answerCancel?.(new Response(null, { status: 204 }));
    await screen.findByText('Cancelled. Nothing was sent; your message is back in the box.');
    expect(screen.getByRole('log', { name: 'Dinner starts at seven' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(box);
  });

  it.each(['New', 'another follow-up', 'New with two Cancels'] as const)(
    'keeps the box in %s while a follow-up Cancel is answered (sc-172489)',
    async (where) => {
      const another = where === 'another follow-up';
      const two = where === 'New with two Cancels';
      const first = { ...SENT, audience: two ? 'chosen' : 'all', follows: null };
      const other = { ...first, id: 'm_other', state: 'sent', subject: 'The guest entrance' };
      const counting = (id: string, message: string, seconds: number) => ({
        ...first,
        id,
        kind: 'message',
        firstLine: message,
        message,
        state: 'countdown',
        goes: 'countdown',
        sendsAt: new Date(Date.now() + seconds * 1000).toISOString(),
        countdownShownAt: new Date().toISOString(),
        reached: 0,
        deliveries: [],
        follows: first.id,
      });
      const gates = counting('m_2', 'Gates open at six', 8);
      const music = counting('m_3', 'Music starts at seven', 9);
      const answers = new Map<string, (response: Response) => void>();
      const hold = (id: string) => () =>
        new Promise<Response>((resolve) => answers.set(id, resolve));
      const summaries = [...(two ? [music] : []), gates, other, first].map(
        ({ message: _body, deliveries, ...row }) => ({ ...row, deliveries: deliveries.length }),
      );
      const sent = onMessages({
        'GET /api/events/ev_1/messages': () => json({ messages: summaries }),
        'GET /api/events/ev_1/messages/m_1': () => json({ message: first }),
        'GET /api/events/ev_1/messages/m_other': () => json({ message: other }),
        'GET /api/events/ev_1/messages/m_2': () => json({ message: gates }),
        'GET /api/events/ev_1/messages/m_3': () => json({ message: music }),
        'POST /api/events/ev_1/messages/m_2/countdown': () => json({ sendsAt: gates.sendsAt }),
        'POST /api/events/ev_1/messages/m_3/countdown': () => json({ sendsAt: music.sendsAt }),
        'DELETE /api/events/ev_1/messages/m_2/countdown': hold(gates.id),
        'DELETE /api/events/ev_1/messages/m_3/countdown': hold(music.id),
        'GET /api/events/ev_1/messages/preview/g_ada': () => json(ADA_PREVIEW),
        'POST /api/events/ev_1/messages/check': () =>
          json({ people: 4, toldByEmail: 4, cantBeTold: [], rates: 'sealed' }),
      });

      const dinnerRow = () => screen.getByRole('button', { name: /Dinner starts at seven/ });
      const otherRow = () => screen.getByRole('button', { name: /The guest entrance/ });
      await waitFor(() => expect(dinnerRow().textContent).toContain('Follow-up ·'));
      fireEvent.click(dinnerRow());
      const dinner = await screen.findByRole('log', { name: 'Dinner starts at seven' });
      await waitFor(() =>
        expect(within(dinner).getAllByRole('button', { name: 'Cancel' })).toHaveLength(two ? 2 : 1),
      );
      for (const cancel of within(dinner).getAllByRole('button', { name: 'Cancel' }))
        fireEvent.click(cancel);
      await waitFor(() => expect(answers.size).toBe(two ? 2 : 1));

      const typed = another ? 'Parking is round the back' : 'Band call at five';
      if (another) {
        fireEvent.click(otherRow());
        fireEvent.change(await screen.findByRole('textbox', { name: 'Write a follow-up' }), {
          target: { value: 'P' },
        });
      } else {
        fireEvent.click(screen.getByRole('button', { name: 'New' }));
        fireEvent.change(await screen.findByRole('textbox', { name: 'Subject' }), {
          target: { value: 'Music' },
        });
      }
      const box = await screen.findByRole('textbox', { name: 'Message' });
      writeMessage(box, typed);
      box.focus();
      const selection = window.getSelection();
      selection?.collapse(box.firstChild, 4);

      if (two) {
        answers.get(music.id)?.(new Response(null, { status: 204 }));
        await screen.findByText('Cancelled.');
      }
      answers.get(gates.id)?.(new Response(null, { status: 204 }));
      await waitFor(() => expect(dinnerRow().textContent).not.toContain('Follow-up ·'));
      if (!two) await screen.findByText('Cancelled.');
      expect(screen.getByRole('textbox', { name: 'Message' })).toBe(box);
      expect(box.textContent).toBe(typed);
      expect(document.activeElement).toBe(box);
      expect(selection?.anchorNode).toBe(box.firstChild);
      expect(selection?.anchorOffset).toBe(4);
      const line = 'Cancelled. Nothing was sent; your message is back in the box.';
      expect(screen.queryByText(line)).toBeNull();
      if (another) expect(screen.getByRole('log', { name: 'The guest entrance' })).toBeTruthy();
      else
        expect((screen.getByRole('textbox', { name: 'Subject' }) as HTMLInputElement).value).toBe(
          'Music',
        );

      fireEvent.click(dinnerRow());
      await screen.findByText(line);
      expect(screen.getByRole('log', { name: 'Dinner starts at seven' })).toBeTruthy();
      expect(
        screen.getByText(
          'A follow-up goes to the same 4 guests, under the first message on their page.',
        ),
      ).toBeTruthy();
      expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(
        two ? 'Gates open at six\n\nMusic starts at seven' : 'Gates open at six',
      );
      if (two) {
        await previewOn();
        expect(await screen.findByRole('heading', { name: 'As Ada Obi will see it' })).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
        fireEvent.click(screen.getByRole('button', { name: 'Send' }));
        await screen.findByRole('button', { name: 'Send to 4 people' });
        expect(
          sent.find(({ line }) => line === 'POST /api/events/ev_1/messages/check')?.body,
        ).toMatchObject({
          follows: first.id,
          audience: 'chosen',
          guestIds: expect.arrayContaining(['g_ada', 'g_kwame']),
        });
      }
    },
  );

  it('puts a follow-up back once when its conversation is read again in New before Soirely’s late yes (lead on #7317)', async () => {
    const first = { ...SENT, audience: 'all', follows: null };
    let state = 'countdown';
    const gates = () => ({
      ...first,
      id: 'm_2',
      kind: 'message',
      firstLine: 'Gates open at six',
      message: 'Gates open at six',
      state,
      goes: 'countdown',
      sendsAt: state === 'countdown' ? new Date(Date.now() + 2_000).toISOString() : null,
      countdownShownAt: new Date().toISOString(),
      reached: 0,
      deliveries: [],
      follows: first.id,
    });
    let answerCancel: ((response: Response) => void) | undefined;
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({
          messages: [
            ...(state === 'countdown' ? [{ ...gates(), deliveries: 0 }] : []),
            { ...first, deliveries: first.deliveries.length },
          ],
        }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: first }),
      'GET /api/events/ev_1/messages/m_2': () => json({ message: gates() }),
      'POST /api/events/ev_1/messages/m_2/countdown': () => json({ sendsAt: gates().sendsAt }),
      'DELETE /api/events/ev_1/messages/m_2/countdown': () =>
        new Promise<Response>((resolve) => {
          answerCancel = resolve;
        }),
    });
    vi.useFakeTimers({
      toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
      shouldAdvanceTime: true,
    });

    const dinnerRow = () => screen.getByRole('button', { name: /Dinner starts at seven/ });
    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    const dinner = await screen.findByRole('log', { name: 'Dinner starts at seven' });
    fireEvent.click(await within(dinner).findByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(answerCancel).toBeDefined());

    await vi.advanceTimersByTimeAsync(21_000);
    expect(
      (await screen.findAllByText(/We cannot yet confirm whether the message was cancelled\./u))
        .length,
    ).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'New' }));
    await screen.findByRole('textbox', { name: 'Subject' });

    state = 'cancelled';
    await vi.advanceTimersByTimeAsync(4_000);
    fireEvent.click(dinnerRow());
    const line = 'Cancelled. Nothing was sent; your message is back in the box.';
    await screen.findByText(line);
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe('Gates open at six');

    answerCancel?.(new Response(null, { status: 204 }));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe('Gates open at six');
    expect(screen.getAllByText(line)).toHaveLength(1);
    vi.useRealTimers();
  }, 15_000);

  it.each([
    ['before', 'send', false],
    ['after', 'send', false],
    ['before', 'schedule', false],
    ['before', 'send', true],
    ['before', 'schedule', true],
    ['failure first', 'send', true, 'offline'],
    ['failure first', 'send', true, 'refused'],
    ['failure first', 'schedule', true, 'offline'],
    ['failure first', 'schedule', true, 'refused'],
    ['failure first', 'send', true, 'refused', 'later'],
    ['failure first', 'send', true, 'refused', 'cancel refused'],
  ] as const)(
    'settles a held Cancel (%s, %s, failure: %s, reason: %s, next: %s)',
    async (order, action, fails, reason?, next?) => {
      let answerSend: ((response: Response) => void) | undefined;
      let loseConnection: ((error: Error) => void) | undefined;
      let answerCancel: ((response?: Response) => void) | undefined;
      const counting = (id: string, words: string, inMs: number) => ({
        ...SENT,
        id,
        firstLine: words,
        message: words,
        state: 'countdown',
        goes: 'countdown',
        sendsAt: new Date(Date.now() + inMs).toISOString(),
        countdownShownAt: new Date().toISOString(),
        reached: 0,
        deliveries: [],
        follows: 'm_1',
      });
      const SECOND = counting('m_2', 'Gates open at six', 9_000);
      const THIRD = {
        ...counting('m_3', 'Parking is round the back', 20_000),
        ...(action === 'schedule' && {
          goes: 'later',
          state: 'scheduled',
          sendsAt: null,
          goesAt: SCHEDULED.goesAt,
        }),
        countdownShownAt: null,
      };
      const { message: _body, deliveries, ...summary } = { ...SENT, follows: null };
      const { message: _m, deliveries: _d, ...second } = SECOND;
      const sent = onMessages({
        'GET /api/events/ev_1/messages': () =>
          json({
            messages: [
              { ...second, deliveries: 0 },
              { ...summary, deliveries: deliveries.length },
            ],
          }),
        'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...SENT, follows: null } }),
        'GET /api/events/ev_1/messages/m_2': () => json({ message: SECOND }),
        'GET /api/events/ev_1/messages/m_3': () =>
          action === 'schedule' ? json({ message: THIRD }) : new Promise<Response>(() => undefined),
        'POST /api/events/ev_1/messages/check': () =>
          json({ people: 3, toldByEmail: 2, cantBeTold: [] }),
        'POST /api/events/ev_1/messages': () =>
          new Promise<Response>((resolve, reject) => {
            answerSend = resolve;
            loseConnection = reject;
          }),
        'POST /api/events/ev_1/messages/m_2/countdown': () => json({ sendsAt: SECOND.sendsAt }),
        'POST /api/events/ev_1/messages/m_3/countdown': () => json({ sendsAt: THIRD.sendsAt }),
        'DELETE /api/events/ev_1/messages/m_2/countdown': () =>
          new Promise<Response>((resolve) => {
            answerCancel = (response = new Response(null, { status: 204 })) => resolve(response);
          }),
      });

      fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
      fireEvent.change(await screen.findByRole('textbox', { name: 'Write a follow-up' }), {
        target: { value: 'P' },
      });
      writeMessage(
        await screen.findByRole('textbox', { name: 'Message' }),
        'Parking is round the back',
      );
      const conversation = screen.getByRole('log', { name: 'Dinner starts at seven' });
      const cancel = () =>
        fireEvent.click(
          within(conversation).getAllByRole('button', { name: 'Cancel' })[0] as HTMLElement,
        );
      if (action === 'schedule') cancel();
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      fireEvent.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: action === 'schedule' ? 'Later…' : 'Send to 3 people',
        }),
      );

      if (action === 'schedule') {
        const dialog = await screen.findByRole('dialog', { name: 'When it goes' });
        fireEvent.change(within(dialog).getByLabelText('Date'), {
          target: { value: '2030-11-15' },
        });
        fireEvent.change(within(dialog).getByLabelText('Time'), { target: { value: '20:00' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Schedule' }));
      }
      await waitFor(() => expect(answerSend).toBeDefined());
      expect(
        sent.find(({ line }) => line === 'POST /api/events/ev_1/messages')?.idempotencyKey,
      ).toMatch(/^[\da-f-]{36}$/u);
      const answer = () =>
        answerSend?.(
          json(
            {
              id: 'm_3',
              queued: {},
              notSent: {},
              goesAt: THIRD.sendsAt ?? SCHEDULED.goesAt,
              message: THIRD,
            },
            202,
          ),
        );
      if (order === 'after') {
        answer();
        await waitFor(() =>
          expect(within(conversation).getAllByRole('button', { name: 'Cancel' })).toHaveLength(2),
        );
      }
      if (action === 'send') cancel();
      await waitFor(() => expect(answerCancel).toBeDefined());
      if (order === 'failure first') {
        const words =
          reason === 'offline' ? 'Check your connection and try again.' : 'Try again in a moment.';
        const failure =
          action === 'send'
            ? `Not sent. ${words}`
            : new RegExp(String.raw`^Not scheduled for .+ at 20:00\. ${words}$`);
        if (reason === 'offline') loseConnection?.(new TypeError('Offline'));
        else answerSend?.(json({ title: 'Refused' }, 500));

        const failed = await within(conversation).findByText(failure);
        expect(failed.getAttribute('role')).toBe('alert');
        const cancelledWords = 'Cancelled. Nothing was sent; your message is back in the box.';

        if (next === 'cancel refused') {
          answerCancel?.(json({ state: 'sent' }, 409));
          await screen.findByText('Not cancelled. It went before your Cancel reached Soirely.');
          fireEvent.click(screen.getByRole('button', { name: 'Change it' }));
          expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(
            'Parking is round the back',
          );
          expect(within(conversation).queryByText(cancelledWords)).toBeNull();
          expect(within(conversation).queryByText(failure)).toBeNull();
          return;
        }

        if (next === 'later') {
          fireEvent.click(screen.getByRole('button', { name: 'Later…' }));
          const dialog = await screen.findByRole('dialog', { name: 'When it goes' });
          expect(within(conversation).queryByText(failure)).toBeNull();
          fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
          answerCancel?.();
          await within(conversation).findByText(cancelledWords);
          expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(
            'Gates open at six\n\nParking is round the back',
          );
          expect(within(conversation).queryByText(failure)).toBeNull();
          return;
        }

        const editor = screen.getByRole('textbox', { name: 'Message' });
        editor.focus();
        answerCancel?.();
        const cancelled = await within(conversation).findByText(cancelledWords);
        const beside = within(conversation).getByText(failure);
        expect(cancelled.getAttribute('role')).toBe('status');
        expect(
          cancelled.compareDocumentPosition(beside) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        expect(beside.getAttribute('role')).toBeNull();
        expect(beside.getAttribute('aria-live')).toBeNull();
        expect(within(conversation).queryByRole('button', { name: 'Try again' })).toBeNull();
        const box = screen.getByRole('textbox', { name: 'Message' });
        expect(box).toBe(editor);
        expect(box.textContent).toBe('Gates open at six\n\nParking is round the back');
        await waitFor(() => expect(document.activeElement).toBe(box));
        expect(sent.filter(({ line }) => line === 'POST /api/events/ev_1/messages')).toHaveLength(
          1,
        );

        if (reason === 'offline') {
          writeMessage(box, 'Still here');
          expect(within(conversation).getByText(failure)).toBeTruthy();
          writeMessage(box, '');
        } else {
          fireEvent.click(screen.getByRole('button', { name: 'Send' }));
          fireEvent.click(await screen.findByRole('button', { name: 'Change it' }));
        }
        expect(within(conversation).queryByText(failure)).toBeNull();
        expect(within(conversation).getByText(cancelled.textContent ?? '')).toBeTruthy();
        return;
      }
      answerCancel?.();

      await waitFor(() =>
        expect(sent.map(({ line }) => line)).toContain(
          'DELETE /api/events/ev_1/messages/m_2/countdown',
        ),
      );
      await screen.findByText('Cancelled. Nothing was sent; your message is back in the box.');
      expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(
        'Gates open at six',
      );
      if (fails) {
        const original = answerSend;
        original?.(json({ title: 'Refused' }, 500));
        const failure =
          action === 'send'
            ? 'Not sent. Try again in a moment.'
            : /^Not scheduled for .+ at .+\. Try again in a moment\.$/;
        await within(conversation).findByText(failure);
        const retry = within(conversation).getByRole('button', { name: 'Try again' });
        retry.focus();
        fireEvent.click(retry);
        fireEvent.click(retry);
        await waitFor(() => expect(answerSend).not.toBe(original));
        expect(retry.getAttribute('aria-disabled')).toBe('true');
        expect(document.activeElement).toBe(retry);
        expect(within(conversation).queryByText(failure)).toBeNull();
        const sends = sent.filter(({ line }) => line === 'POST /api/events/ev_1/messages');
        expect(sends).toHaveLength(2);
        expect(sends[1]?.idempotencyKey).toBe(sends[0]?.idempotencyKey);
        const payload = ({ pressedAt: _pressedAt, ...body }: Record<string, unknown>) => body;
        expect(payload(sends[1]?.body as Record<string, unknown>)).toEqual(
          payload(sends[0]?.body as Record<string, unknown>),
        );
        const retried = answerSend;
        retried?.(json({ title: 'Refused again' }, 500));
        await within(conversation).findByText(failure);
        expect(within(conversation).getByRole('button', { name: 'Try again' })).toBe(retry);
        fireEvent.click(retry);
        await waitFor(() => expect(answerSend).not.toBe(retried));
      }
      if (order === 'before') answer();
      if (fails) {
        await waitFor(() =>
          expect(within(conversation).queryByRole('button', { name: 'Try again' })).toBeNull(),
        );
      }
      if (fails && action === 'schedule') {
        await screen.findByText(/^Scheduled for .+ at .+\.$/);
      } else {
        await within(conversation).findByText('Parking is round the back');
      }
      expect(
        screen.getByText('Cancelled. Nothing was sent; your message is back in the box.'),
      ).toBeTruthy();
      const open = screen.getByRole('log', { name: 'Dinner starts at seven' });
      expect(within(open).queryAllByRole('button', { name: 'Cancel' })).toHaveLength(
        action === 'send' ? 1 : 0,
      );
      if (!(fails && action === 'schedule'))
        expect(await within(open).findByText('Parking is round the back')).toBeTruthy();
      expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(
        'Gates open at six',
      );
    },
  );

  it.each(['send', 'retry', 'schedule'] as const)(
    'keeps New across navigation and settles its own row (%s)',
    async (action) => {
      const refused = action !== 'send';
      let answerNew: ((response: Response) => void) | undefined;
      const { message: _body, deliveries, ...row } = { ...SENT, follows: null };
      const reply = { ...SENT, id: 'new_message', follows: null, message: 'Shuttle leaves at six' };
      const scheduled = { ...SCHEDULED, id: reply.id, follows: null, message: reply.message };
      const sent = onMessages({
        'GET /api/events/ev_1/messages': () =>
          json({ messages: [{ ...row, deliveries: deliveries.length }] }),
        'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...SENT, follows: null } }),
        'GET /api/events/ev_1/messages/new_message': () => json({ message: scheduled }),
        'POST /api/events/ev_1/messages/check': () =>
          json({ people: 3, toldByEmail: 2, cantBeTold: [] }),
        'POST /api/events/ev_1/messages': () =>
          new Promise<Response>((resolve) => {
            answerNew = resolve;
          }),
      });

      fireEvent.click(await screen.findByRole('button', { name: 'New' }));
      writeMessage(await screen.findByRole('textbox', { name: 'Message' }), reply.message);
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      fireEvent.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: 'Send to 3 people',
        }),
      );
      await waitFor(() => expect(answerNew).toBeDefined());
      const dinner = await screen.findByRole('button', { name: /Dinner starts at seven/ });
      fireEvent.click(dinner);
      expect(dinner.getAttribute('aria-current')).toBe('true');
      expect(screen.getByRole('button', { name: /^New message, / })).toBeTruthy();

      const original = answerNew;
      original?.(
        refused
          ? json({ title: 'Refused' }, 500)
          : json({ id: reply.id, message: reply, queued: {}, notSent: {} }, 202),
      );
      await screen.findByRole('log', { name: 'Dinner starts at seven' });
      if (refused) {
        const kept = await screen.findByRole('button', { name: /^New message, .+Not sent$/ });
        expect(screen.getByRole('log', { name: 'Dinner starts at seven' })).toBeTruthy();
        fireEvent.click(kept);
        const check = await screen.findByRole('alertdialog');
        const line = within(check).getByText('Not sent. Try again in a moment.');
        await waitFor(() => expect(document.activeElement).toBe(line));
        if (action === 'schedule') {
          fireEvent.click(within(check).getByRole('button', { name: 'Later…' }));
          const dialog = await screen.findByRole('dialog', { name: 'When it goes' });
          fireEvent.change(within(dialog).getByLabelText('Date'), {
            target: { value: '2030-11-15' },
          });
          fireEvent.change(within(dialog).getByLabelText('Time'), { target: { value: '20:00' } });
          fireEvent.click(within(dialog).getByRole('button', { name: 'Schedule' }));
          await waitFor(() => expect(answerNew).not.toBe(original));
          answerNew?.(
            json({ id: scheduled.id, queued: {}, notSent: {}, goesAt: scheduled.goesAt }, 202),
          );
          await screen.findByText(/^Scheduled for .+ at .+\.$/);
          expect(screen.queryByRole('button', { name: /^New message, / })).toBeNull();

          fireEvent.click(screen.getByRole('button', { name: 'New' }));
          expect((await screen.findByRole('textbox', { name: 'Message' })).textContent).toBe('');
          expect(screen.queryByRole('alertdialog')).toBeNull();
        } else {
          fireEvent.click(within(check).getByRole('button', { name: 'Send to 3 people' }));
          await waitFor(() => expect(answerNew).not.toBe(original));
          const attempts = sent.filter(({ line: url }) => url === 'POST /api/events/ev_1/messages');
          expect(attempts[1]?.idempotencyKey).toBe(attempts[0]?.idempotencyKey);
        }
      } else {
        await waitFor(() =>
          expect(screen.queryByRole('button', { name: /^New message, / })).toBeNull(),
        );
        expect(screen.getByRole('log', { name: 'Dinner starts at seven' })).toBeTruthy();
      }
    },
  );

  it('cancels only the newest of two follow-ups counting on Cmd/Ctrl+Z (lead’s #171748 on sc-134137)', async () => {
    const counting = (id: string, words: string, inMs: number) => ({
      ...SENT,
      id,
      firstLine: words,
      message: words,
      state: 'countdown',
      goes: 'countdown',
      sendsAt: new Date(Date.now() + inMs).toISOString(),
      countdownShownAt: new Date().toISOString(),
      reached: 0,
      deliveries: [],
      follows: 'm_1',
    });
    const SECOND = counting('m_2', 'Gates open at six', 6_000);
    const THIRD = counting('m_3', 'Parking is round the back', 9_000);
    const { message: _body, deliveries, ...summary } = { ...SENT, follows: null };
    const row = ({ message: _m, deliveries: _d, ...rest }: typeof SECOND) => ({
      ...rest,
      deliveries: 0,
    });
    const sent = onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({
          messages: [row(THIRD), row(SECOND), { ...summary, deliveries: deliveries.length }],
        }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...SENT, follows: null } }),
      'GET /api/events/ev_1/messages/m_2': () => json({ message: SECOND }),
      'GET /api/events/ev_1/messages/m_3': () => json({ message: THIRD }),
      'POST /api/events/ev_1/messages/m_2/countdown': () => json({ sendsAt: SECOND.sendsAt }),
      'POST /api/events/ev_1/messages/m_3/countdown': () => json({ sendsAt: THIRD.sendsAt }),
      'DELETE /api/events/ev_1/messages/m_3/countdown': () => new Response(null, { status: 204 }),
    });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    const conversation = await screen.findByRole('log', { name: 'Dinner starts at seven' });
    await waitFor(() =>
      expect(within(conversation).getAllByRole('button', { name: 'Cancel' })).toHaveLength(2),
    );

    fireEvent.keyDown(document, { key: 'z', ctrlKey: true });

    await waitFor(() =>
      expect(sent.map(({ line }) => line)).toContain(
        'DELETE /api/events/ev_1/messages/m_3/countdown',
      ),
    );
    expect(sent.map(({ line }) => line)).not.toContain(
      'DELETE /api/events/ev_1/messages/m_2/countdown',
    );
  });

  it('shows a scheduled follow-up in its conversation before the list has it (sc-131925)', async () => {
    const FOLLOW = {
      ...SCHEDULED,
      id: 'm_2',
      firstLine: 'Gates open at six',
      message: 'Gates open at six',
      deliveries: [],
      follows: 'm_1',
    };
    const { message: _body, deliveries, ...summary } = { ...SENT, follows: null };
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...summary, deliveries: deliveries.length }] }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...SENT, follows: null } }),
      'GET /api/events/ev_1/messages/m_2': () => json({ message: FOLLOW }),
      'POST /api/events/ev_1/messages/check': () =>
        json({ people: 3, toldByEmail: 2, cantBeTold: [] }),
      'POST /api/events/ev_1/messages': () =>
        json({ id: 'm_2', queued: {}, notSent: {}, goesAt: '2030-11-15T19:00:00+00:00' }, 202),
    });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Write a follow-up' }), {
      target: { value: 'G' },
    });
    writeMessage(await screen.findByRole('textbox', { name: 'Message' }), 'Gates open at six');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Later…' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'When it goes' });
    fireEvent.change(within(dialog).getByLabelText('Date'), { target: { value: '2030-11-15' } });
    fireEvent.change(within(dialog).getByLabelText('Time'), { target: { value: '20:00' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Schedule' }));

    const conversation = await screen.findByRole('log', { name: 'Dinner starts at seven' });
    expect(await within(conversation).findByText('Gates open at six')).toBeTruthy();
  });

  it('takes a cancelled follow-up out of its conversation and its row at once, whatever the list still says (sc-131925)', async () => {
    const FOLLOW = {
      ...SENT,
      id: 'm_2',
      firstLine: 'Gates open at six',
      message: 'Gates open at six',
      state: 'countdown',
      goes: 'countdown',
      sendsAt: new Date(Date.now() + 10_000).toISOString(),
      reached: 0,
      deliveries: [],
      follows: 'm_1',
    };
    const { message: _body, deliveries, ...summary } = { ...SENT, follows: null };
    const { message: _follow, deliveries: _none, ...followRow } = FOLLOW;
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({
          messages: [
            { ...followRow, deliveries: 0 },
            { ...summary, deliveries: deliveries.length },
          ],
        }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...SENT, follows: null } }),
      'GET /api/events/ev_1/messages/m_2': () => json({ message: FOLLOW }),
      'POST /api/events/ev_1/messages/check': () =>
        json({ people: 3, toldByEmail: 2, cantBeTold: [] }),
      'POST /api/events/ev_1/messages': () =>
        json({ id: 'm_2', queued: {}, notSent: {}, goesAt: null }, 202),
      'DELETE /api/events/ev_1/messages/m_2/countdown': () => new Response(null, { status: 204 }),
    });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Write a follow-up' }), {
      target: { value: 'G' },
    });
    writeMessage(await screen.findByRole('textbox', { name: 'Message' }), 'Gates open at six');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 3 people',
      }),
    );
    const conversation = await screen.findByRole('log', { name: 'Dinner starts at seven' });
    fireEvent.click(await within(conversation).findByRole('button', { name: 'Cancel' }));

    await screen.findByText('Cancelled. Nothing was sent; your message is back in the box.');
    const after = screen.getByRole('log', { name: 'Dinner starts at seven' });
    expect(after.querySelector('.mg-countdown')).toBeNull();
    expect(within(after).queryByText('Gates open at six')).toBeNull();
  });

  it('reads a follow-up as Sending, with no Cancel, once its ten seconds are over (sc-131925)', async () => {
    const FOLLOW = {
      ...SENT,
      id: 'm_2',
      firstLine: 'Gates open at six',
      message: 'Gates open at six',
      state: 'countdown',
      goes: 'countdown',
      sendsAt: new Date(Date.now() - 1_000).toISOString(),
      countdownShownAt: new Date(Date.now() - 11_000).toISOString(),
      reached: 0,
      deliveries: [],
      follows: 'm_1',
    };
    const { message: _body, deliveries, ...summary } = { ...SENT, follows: null };
    const { message: _follow, deliveries: _none, ...followRow } = FOLLOW;
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({
          messages: [
            { ...followRow, deliveries: 0 },
            { ...summary, deliveries: deliveries.length },
          ],
        }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...SENT, follows: null } }),
      'GET /api/events/ev_1/messages/m_2': () => json({ message: FOLLOW }),
    });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    const conversation = await screen.findByRole('log', { name: 'Dinner starts at seven' });
    await within(conversation).findByText('Gates open at six');

    await waitFor(() =>
      expect(conversation.querySelector('.mg-sending')?.textContent).toBe('Sending…'),
    );
    expect(within(conversation).queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(
      conversation.querySelector('.mg-sending')?.closest('.mg-receipt')?.querySelector('button'),
    ).toBeNull();
    expect(screen.queryByText(/Sending in/)).toBeNull();
  });

  it('draws a day line above each day’s first message, counted in the event’s zone (sc-124596)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2030-11-11T10:00:00Z'));
    const follow = (id: string, sentAt: string, words: string) => ({
      ...SENT,
      id,
      firstLine: words,
      message: words,
      sentAt,
      follows: 'm_1',
    });
    const thread = [
      { ...SENT, follows: null },
      follow('m_2', '2030-11-10T20:05:00+01:00', 'Parking is behind the hall'),
      follow('m_3', '2030-11-10T23:30:00Z', 'Gates open at six'),
    ];
    const row = ({ message: _body, deliveries, ...summary }: (typeof thread)[number]) => ({
      ...summary,
      deliveries: deliveries.length,
    });
    onMessages({
      'GET /api/events/ev_1/messages': () => json({ messages: thread.map(row).reverse() }),
      ...Object.fromEntries(
        thread.map((one) => [
          `GET /api/events/ev_1/messages/${one.id}`,
          () => json({ message: one }),
        ]),
      ),
    });

    try {
      fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
      expect(await screen.findByText('Gates open at six')).toBeTruthy();

      const stream = screen.getByRole('log');
      const lines = [...stream.querySelectorAll('li.mg-day')];
      expect(lines.map((line) => line.textContent)).toEqual(['Sun, Nov 10', 'Today']);
      expect(lines.every((line) => line.getAttribute('aria-hidden') == null)).toBe(true);
      const items = [...stream.children];
      expect(items.indexOf(lines[0] as Element)).toBe(0);
      expect(
        items.indexOf(lines[1] as Element) <
          items.findIndex((item) => item.textContent?.includes('Gates open at six')),
      ).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('checks, then sends to all guests, and opens what went', async () => {
    const sent = onMessages({
      'POST /api/events/ev_1/messages/check': () =>
        json({
          people: 2,
          toldByEmail: 1,
          cantBeTold: [
            {
              guestId: 'g_kwame',
              name: 'Kwame Mensah',
              reason: 'no_address',
              reasons: [{ channel: 'email', reason: 'no_address' }],
            },
          ],
        }),
      'POST /api/events/ev_1/messages': () =>
        json({ id: 'm_1', queued: { email: 1 }, notSent: { email: 1 } }, 202),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: SENT }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Dinner starts at seven');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const check = await screen.findByRole('alertdialog');
    expect(within(check).getByText('Sending to 2 people cannot be undone.')).toBeTruthy();
    expect(within(check).getByText('Kwame Mensah · No email address')).toBeTruthy();

    fireEvent.click(within(check).getByRole('button', { name: 'Send to 2 people' }));

    expect(await screen.findByRole('heading', { name: 'Dinner starts at seven' })).toBeTruthy();
    expect(sent.find(({ line }) => line === 'POST /api/events/ev_1/messages')?.body).toEqual({
      audience: 'all',
      subject: null,
      message: 'Dinner starts at seven',
      follows: null,
      channels: ['email'],
      goes: 'countdown',
      pressedAt: expect.any(String),
    });

    fireEvent.click(screen.getByRole('button', { name: /Who it reached/ }));
    const kwame = (await screen.findByText('Kwame Mensah')).closest('li');
    expect(kwame?.textContent).toContain('Email · No email address');
    expect(screen.getByText('Bisi Ade').closest('li')?.textContent).toContain(
      'Bounced · This address doesn’t exist (5.1.1)',
    );
    expect(screen.getByText('Tunde Bello').closest('li')?.textContent).toContain(
      'SMS · Failed · Number not in use (30005)',
    );
  });

  it('shows a New message’s countdown and reports it from the send’s answer, with no read of it in between (lead’s #171958 on sc-134137)', async () => {
    const sendsAt = new Date(Date.now() + 20_000).toISOString();
    const message = {
      ...SENT,
      deliveries: [],
      reached: 0,
      state: 'countdown',
      goes: 'countdown',
      sendsAt,
      countdownShownAt: null,
    };
    const sent = onMessages({
      'POST /api/events/ev_1/messages/check': () =>
        json({ people: 1, toldByEmail: 1, cantBeTold: [] }),
      'POST /api/events/ev_1/messages': () =>
        json({ id: 'm_1', queued: {}, notSent: {}, goesAt: sendsAt, message }, 202),
      'GET /api/events/ev_1/messages/m_1': () => new Promise<Response>(() => undefined),
      'POST /api/events/ev_1/messages/m_1/countdown': () => json({ sendsAt }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Dinner starts at seven');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 1 person',
      }),
    );

    expect(await screen.findByRole('button', { name: 'Cancel' })).toBeTruthy();
    await waitFor(() =>
      expect(sent.map(({ line }) => line)).toContain(
        'POST /api/events/ev_1/messages/m_1/countdown',
      ),
    );
  });

  it('reads Sending…, with no Cancel, once Soirely answers the countdown’s report that the message has gone (lead’s #171958 on sc-134137)', async () => {
    const sendsAt = new Date(Date.now() + 20_000).toISOString();
    const message = {
      ...SENT,
      deliveries: [],
      reached: 0,
      state: 'countdown',
      goes: 'countdown',
      sendsAt,
      countdownShownAt: null,
    };
    onMessages({
      'POST /api/events/ev_1/messages/check': () =>
        json({ people: 1, toldByEmail: 1, cantBeTold: [] }),
      'POST /api/events/ev_1/messages': () =>
        json({ id: 'm_1', queued: {}, notSent: {}, goesAt: sendsAt, message }, 202),
      'GET /api/events/ev_1/messages/m_1': () => new Promise<Response>(() => undefined),
      'POST /api/events/ev_1/messages/m_1/countdown': () =>
        json({ error: { code: 'conflict', message: 'It has gone.' } }, 409),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Dinner starts at seven');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 1 person',
      }),
    );

    await waitFor(() =>
      expect(document.querySelector('.mg-sending')?.textContent).toBe('Sending…'),
    );
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  });

  it('waits ten seconds on the message, and Cancel puts it back in the box with nothing sent (sc-3963)', async () => {
    const sendsAt = new Date(Date.now() + 10_000).toISOString();
    const sent = onMessages({
      'POST /api/events/ev_1/messages/check': () =>
        json({ people: 1, toldByEmail: 1, cantBeTold: [] }),
      'POST /api/events/ev_1/messages': () =>
        json({ id: 'm_1', queued: {}, notSent: {}, goesAt: null }, 202),
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: { ...SENT, deliveries: [], state: 'countdown', sendsAt } }),
      'DELETE /api/events/ev_1/messages/m_1/countdown': () => new Response(null, { status: 204 }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Subject' }), {
      target: { value: 'Dinner' },
    });
    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Dinner starts at seven');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 1 person',
      }),
    );

    const cancel = await screen.findByRole('button', { name: 'Cancel' });
    expect(screen.getAllByText(/^Sending in (10|9)…$/u).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /Who it reached/ })).toBeNull();

    fireEvent.click(cancel);

    expect(
      await screen.findByText('Cancelled. Nothing was sent; your message is back in the box.'),
    ).toBeTruthy();
    expect(sent.some(({ line }) => line === 'DELETE /api/events/ev_1/messages/m_1/countdown')).toBe(
      true,
    );
    expect((screen.getByRole('textbox', { name: 'Subject' }) as HTMLInputElement).value).toBe(
      'Dinner',
    );
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(
      'Dinner starts at seven',
    );
  });

  describe('a slow answer keeps the ten seconds (sc-134137)', () => {
    function sendNew(answers: Record<string, Answer>) {
      const sent = onMessages({
        'POST /api/events/ev_1/messages/check': () =>
          json({ people: 1, toldByEmail: 1, cantBeTold: [] }),
        ...answers,
      });

      return {
        sent,
        press: async () => {
          fireEvent.click(await screen.findByRole('button', { name: 'New' }));
          writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Dinner starts at seven');
          fireEvent.click(screen.getByRole('button', { name: 'Send' }));
          const check = await screen.findByRole('alertdialog');
          fireEvent.click(within(check).getByRole('button', { name: 'Send to 1 person' }));

          return check;
        },
      };
    }

    function counting(id: string, sendsAt: string, countdownShownAt: string | null = null) {
      return {
        'POST /api/events/ev_1/messages': () =>
          json({ id, queued: {}, notSent: {}, goesAt: sendsAt }, 202),
        [`GET /api/events/ev_1/messages/${id}`]: () =>
          json({
            message: { ...SENT, id, deliveries: [], state: 'countdown', sendsAt, countdownShownAt },
          }),
      };
    }

    function reads(): string | undefined {
      return document.querySelector('.mg-countdown-words')?.textContent ?? undefined;
    }

    it('reads Sending in 10… however late the answer came, and tells Soirely the countdown shows', async () => {
      const late = new Date(Date.now() + 14_000).toISOString();
      const { sent, press } = sendNew(counting('m_late', late));

      await press();

      await screen.findByRole('button', { name: 'Cancel' });
      expect(reads()).toBe('Sending in 10…');
      await waitFor(() =>
        expect(sent.map(({ line }) => line)).toContain(
          'POST /api/events/ev_1/messages/m_late/countdown',
        ),
      );
    });

    it('reads two at a time, and lets every read out go when a countdown starts, so its start waits behind none (qa7’s #161653)', async () => {
      const { sent, press } = sendNew(
        counting('m_queued', new Date(Date.now() + 9_000).toISOString()),
      );
      const answer = vi.mocked(globalThis.fetch).getMockImplementation();
      const out = new Set<string>();
      let most = 0;
      let outAtStart: number | null = null;
      vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
        const path = new URL(String(input)).pathname;
        const method = init?.method ?? 'GET';
        if (method === 'POST' && path.endsWith('/m_queued/countdown')) outAtStart = out.size;
        const read =
          method === 'GET' && path.startsWith('/api/events/ev_1/') && !path.endsWith('/m_queued');
        if (!read) return (answer as typeof fetch)(input, init);
        const key = `${path} ${sent.length}`;
        out.add(key);
        most = Math.max(most, out.size);
        try {
          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(resolve, 40);
            init?.signal?.addEventListener('abort', () => {
              clearTimeout(timer);
              reject(new DOMException('aborted', 'AbortError'));
            });
          });
        } finally {
          out.delete(key);
        }

        return (answer as typeof fetch)(input, init);
      });

      await press();

      await waitFor(() => expect(outAtStart).not.toBeNull());
      expect(outAtStart).toBe(0);
      expect(most).toBeLessThanOrEqual(2);
    });

    it('reads Sending in 10… when Soirely’s time for it is sooner, before any page showed it (Decided, 12 Dec)', async () => {
      const { press } = sendNew(counting('m_soon', new Date(Date.now() + 6_500).toISOString()));

      await press();

      await screen.findByRole('button', { name: 'Cancel' });
      expect(reads()).toBe('Sending in 10…');
    });

    it('never counts past the time Soirely has left once a page showed it', async () => {
      const { press } = sendNew(
        counting(
          'm_short',
          new Date(Date.now() + 6_500).toISOString(),
          new Date(Date.now() - 3_500).toISOString(),
        ),
      );

      await press();

      await screen.findByRole('button', { name: 'Cancel' });
      expect(reads()).toMatch(/^Sending in (7|6)…$/u);
    });

    it('holds the countdown while a Cancel is on its way, and carries on when it does not reach Soirely', async () => {
      let refuse: (() => void) | undefined;
      const { sent, press } = sendNew({
        ...counting('m_hold', new Date(Date.now() + 20_000).toISOString()),
        'DELETE /api/events/ev_1/messages/m_hold/countdown': () =>
          new Promise<Response>((_, reject) => {
            refuse = () => reject(new TypeError('offline'));
          }),
      });
      await press();
      const cancel = await screen.findByRole('button', { name: 'Cancel' });

      vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
      fireEvent.click(cancel);
      const held = reads();
      fireEvent.click(cancel);
      vi.setSystemTime(Date.now() + 4_000);
      await new Promise((resolve) => setTimeout(resolve, 400));

      expect(reads()).toBe(held);
      expect(
        sent.filter(({ line }) => line === 'DELETE /api/events/ev_1/messages/m_hold/countdown'),
      ).toHaveLength(1);

      refuse?.();
      await waitFor(() => expect(reads()).toMatch(/^Sending in (6|5)…$/u));
      expect(screen.queryByText(/^Cancelled\./u)).toBeNull();
      vi.useRealTimers();
    });

    it('gives up on a Cancel Soirely never answers after five seconds, and lets it be pressed again', async () => {
      const { sent, press } = sendNew({
        ...counting('m_silent', new Date(Date.now() + 20_000).toISOString()),
        'DELETE /api/events/ev_1/messages/m_silent/countdown': () =>
          new Promise<Response>(() => undefined),
      });
      await press();
      const cancel = await screen.findByRole('button', { name: 'Cancel' });

      vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
      fireEvent.click(cancel);
      const held = reads();
      await vi.advanceTimersByTimeAsync(4_000);
      expect(reads()).toBe(held);
      expect(screen.queryByText('Not cancelled. Check your connection and try again.')).toBeNull();

      await vi.advanceTimersByTimeAsync(1_500);
      expect(
        await screen.findByText('Not cancelled. Check your connection and try again.'),
      ).toBeTruthy();
      await waitFor(() => expect(reads()).toMatch(/^Sending in (5|4)…$/u));

      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      await waitFor(() =>
        expect(
          sent.filter(({ line }) => line === 'DELETE /api/events/ev_1/messages/m_silent/countdown'),
        ).toHaveLength(2),
      );
      vi.useRealTimers();
    });

    it('holds Sending in 1… through a Cancel Soirely answers seven seconds later, then puts the words back with the cancelled line (qa2’s #166521)', async () => {
      const { press } = sendNew({
        ...counting('m_slow', new Date(Date.now() + 14_000).toISOString()),
        'DELETE /api/events/ev_1/messages/m_slow/countdown': () =>
          new Promise<Response>((answer) => {
            setTimeout(() => answer(new Response(null, { status: 204 })), 7_000);
          }),
      });
      vi.useFakeTimers({
        toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
        shouldAdvanceTime: true,
      });
      await press();
      await screen.findByRole('button', { name: 'Cancel' });
      while (reads() !== 'Sending in 1…' && reads() != null) await vi.advanceTimersByTimeAsync(250);
      expect(reads()).toBe('Sending in 1…');
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      for (let waited = 0; waited < 6_500; waited += 500) {
        await vi.advanceTimersByTimeAsync(500);
        expect(reads()).toBe('Sending in 1…');
      }
      await vi.advanceTimersByTimeAsync(1_000);

      expect(
        await screen.findByText('Cancelled. Nothing was sent; your message is back in the box.'),
      ).toBeTruthy();
      expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(
        'Dinner starts at seven',
      );
      expect(screen.queryByText(/It went|Not cancelled/u)).toBeNull();
    });

    it('puts the words back with the cancelled line when Soirely’s yes comes after the Cancel stopped waiting (sc-182335)', async () => {
      const { press } = sendNew({
        ...counting('m_later', new Date(Date.now() + 14_000).toISOString()),
        'DELETE /api/events/ev_1/messages/m_later/countdown': () =>
          new Promise<Response>((answer) => {
            setTimeout(() => answer(new Response(null, { status: 204 })), 30_000);
          }),
      });
      vi.useFakeTimers({
        toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
        shouldAdvanceTime: true,
      });
      await press();
      await screen.findByRole('button', { name: 'Cancel' });
      while (reads() !== 'Sending in 1…' && reads() != null) await vi.advanceTimersByTimeAsync(250);
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      await vi.advanceTimersByTimeAsync(22_000);
      expect(
        screen.queryByText('Cancelled. Nothing was sent; your message is back in the box.'),
      ).toBeNull();

      await vi.advanceTimersByTimeAsync(9_000);
      expect(
        await screen.findByText('Cancelled. Nothing was sent; your message is back in the box.'),
      ).toBeTruthy();
      expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(
        'Dinner starts at seven',
      );
      expect(screen.queryByText(/It went|Not cancelled/u)).toBeNull();
      vi.useRealTimers();
    }, 15_000);

    it('counts a follow-up down with its Cancel when the list holds neither it nor its first message (lead on #6741)', async () => {
      const firstGoes = new Date(Date.now() + 2_000).toISOString();
      let firstState = 'countdown';
      let posts = 0;
      let lists = 0;
      const { press } = sendNew({
        'GET /api/events/ev_1/messages': () =>
          lists++ === 0 ? json({ messages: [] }) : new Response(null, { status: 500 }),
        'POST /api/events/ev_1/messages': () =>
          posts++ === 0
            ? json({ id: 'm_first', queued: {}, notSent: {}, goesAt: firstGoes }, 202)
            : json(
                {
                  id: 'm_follow',
                  queued: {},
                  notSent: {},
                  goesAt: new Date(Date.now() + 14_000).toISOString(),
                },
                202,
              ),
        'GET /api/events/ev_1/messages/m_first': () =>
          json({
            message: {
              ...SENT,
              id: 'm_first',
              follows: null,
              deliveries: [],
              sentAt: new Date(Date.now() - 60_000).toISOString(),
              state: firstState,
              sendsAt: firstState === 'countdown' ? firstGoes : null,
            },
          }),
        'GET /api/events/ev_1/messages/m_follow': () =>
          json({
            message: {
              ...SENT,
              id: 'm_follow',
              follows: 'm_first',
              firstLine: 'Gates open at six',
              message: 'Gates open at six',
              deliveries: [],
              sentAt: new Date().toISOString(),
              state: 'countdown',
              sendsAt: new Date(Date.now() + 14_000).toISOString(),
            },
          }),
      });
      vi.useFakeTimers({
        toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
        shouldAdvanceTime: true,
      });
      await press();
      await screen.findByRole('button', { name: 'Cancel' });
      firstState = 'sent';
      while (screen.queryByRole('button', { name: 'Cancel' }) != null)
        await vi.advanceTimersByTimeAsync(500);
      vi.useRealTimers();

      fireEvent.change(await screen.findByRole('textbox', { name: 'Write a follow-up' }), {
        target: { value: 'G' },
      });
      writeMessage(await screen.findByRole('textbox', { name: 'Message' }), 'Gates open at six');
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      fireEvent.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: 'Send to 1 person',
        }),
      );

      expect(await screen.findByRole('button', { name: 'Cancel' })).toBeTruthy();
      expect(reads()).toMatch(/^Sending in (10|9)…$/u);
      expect(lists).toBeGreaterThan(1);
    });

    it('counts down on a first message’s row while the list’s own read of it waits (lead on #6741)', async () => {
      let lists = 0;
      const { press } = sendNew({
        ...counting('m_first', new Date(Date.now() + 14_000).toISOString()),
        'GET /api/events/ev_1/messages': () =>
          lists++ === 0 ? json({ messages: [] }) : new Promise<Response>(() => undefined),
      });
      await press();

      await screen.findByRole('button', { name: 'Cancel' });
      const row = await screen.findByRole('button', { name: /Dinner starts at seven/ });
      expect(row.querySelector('.desk-row-line')?.textContent).toMatch(/^Sending in (10|9)…$/u);
      expect(screen.queryByText('No messages yet')).toBeNull();
    });

    it('waits for a gone message’s own read when its conversation opens again, and says when that read fails (lead on #6741)', async () => {
      const sendsAt = new Date(Date.now() + 14_000).toISOString();
      const other = { ...SENT, id: 'm_other', firstLine: 'Gates open at six', deliveries: 0 };
      let away = false;
      let lists = 0;
      const { press } = sendNew({
        ...counting('m_first', sendsAt),
        'GET /api/events/ev_1/messages/m_first': () =>
          away
            ? new Response(null, { status: 500 })
            : json({
                message: { ...SENT, id: 'm_first', deliveries: [], state: 'countdown', sendsAt },
              }),
        'GET /api/events/ev_1/messages/m_other': () =>
          json({ message: { ...SENT, id: 'm_other', firstLine: 'Gates open at six' } }),
        'GET /api/events/ev_1/messages': () =>
          json({
            messages:
              lists++ === 0
                ? [other]
                : [
                    { ...SENT, id: 'm_first', deliveries: 0, sentAt: new Date().toISOString() },
                    other,
                  ],
          }),
      });
      await press();
      await screen.findByRole('button', { name: 'Cancel' });

      vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
      fireEvent.click(await screen.findByRole('button', { name: /Gates open at six/ }));
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull());
      away = true;
      vi.setSystemTime(Date.now() + 60_000);
      fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));

      expect(await screen.findByText('The messages did not load.')).toBeTruthy();
      expect(screen.queryByText('Sending…')).toBeNull();
    });

    it('counts down on a Send now’s row while the list’s own read waits, and puts it back under Scheduled when Cancel stops it (lead on #6741)', async () => {
      let message: Record<string, unknown> = { ...SCHEDULED, deliveries: [], follows: null };
      let lists = 0;
      onMessages({
        'GET /api/events/ev_1/messages': () =>
          lists++ === 0
            ? json({
                messages: [{ ...SCHEDULED, message: undefined, deliveries: 0, follows: null }],
              })
            : new Promise<Response>(() => undefined),
        'GET /api/events/ev_1/messages/m_1': () => json({ message }),
        'POST /api/events/ev_1/messages/m_1/check': () =>
          json({ people: 1, toldByEmail: 1, cantBeTold: [] }),
        'POST /api/events/ev_1/messages/m_1/send-now': () => {
          const sendsAt = new Date(Date.now() + 14_000).toISOString();
          message = { ...message, state: 'countdown', sendsAt };

          return json({ sendsAt, message: message });
        },
        'DELETE /api/events/ev_1/messages/m_1/countdown': () => {
          message = { ...message, state: 'scheduled', sendsAt: null };

          return new Response(null, { status: 204 });
        },
      });
      const rowIn = (section: string) =>
        within(screen.getByRole('region', { name: section })).queryByRole('button', {
          name: /Dinner starts at seven/,
        });

      fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
      fireEvent.click(await screen.findByRole('button', { name: 'Send now' }));
      const check = await screen.findByRole('alertdialog', { name: 'Check it before it goes' });
      fireEvent.click(await within(check).findByRole('button', { name: 'Send to 1 person' }));
      const cancel = await screen.findByRole('button', { name: 'Cancel' });

      await waitFor(() => expect(screen.queryByRole('region', { name: 'Scheduled' })).toBeNull());
      expect(
        screen
          .getByRole('button', { name: /Dinner starts at seven/ })
          .querySelector('.desk-row-line')?.textContent,
      ).toMatch(/^Sending in (10|9)…$/u);

      fireEvent.click(cancel);

      await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull());
      await waitFor(() => expect(rowIn('Scheduled')).not.toBeNull());
      expect(lists).toBe(1);
    });

    it('shows a Send now’s countdown and reports it from its answer, with no read of it in between (lead’s #171746 on sc-134137)', async () => {
      const sendsAt = new Date(Date.now() + 20_000).toISOString();
      let reads = 0;
      const sent = onMessages({
        'GET /api/events/ev_1/messages': () =>
          json({ messages: [{ ...SCHEDULED, message: undefined, deliveries: 0, follows: null }] }),
        'GET /api/events/ev_1/messages/m_1': () =>
          reads++ === 0
            ? json({ message: { ...SCHEDULED, deliveries: [], follows: null } })
            : new Promise<Response>(() => undefined),
        'POST /api/events/ev_1/messages/m_1/check': () =>
          json({ people: 1, toldByEmail: 1, cantBeTold: [] }),
        'POST /api/events/ev_1/messages/m_1/send-now': () =>
          json({
            sendsAt,
            message: {
              ...SCHEDULED,
              deliveries: [],
              follows: null,
              state: 'countdown',
              sendsAt,
              countdownShownAt: null,
            },
          }),
        'POST /api/events/ev_1/messages/m_1/countdown': () => json({ sendsAt }),
      });

      fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
      fireEvent.click(await screen.findByRole('button', { name: 'Send now' }));
      const check = await screen.findByRole('alertdialog', { name: 'Check it before it goes' });
      fireEvent.click(await within(check).findByRole('button', { name: 'Send to 1 person' }));

      expect(await screen.findByRole('button', { name: 'Cancel' })).toBeTruthy();
      await waitFor(() =>
        expect(sent.map(({ line }) => line)).toContain(
          'POST /api/events/ev_1/messages/m_1/countdown',
        ),
      );
    });

    it('keeps the check greyed and Escape inert while Soirely answers', async () => {
      let answer: ((response: Response) => void) | undefined;
      const { press } = sendNew({
        'POST /api/events/ev_1/messages': () =>
          new Promise<Response>((resolve) => {
            answer = resolve;
          }),
      });
      const check = await press();

      for (const name of ['Send to 1 person', 'Later…', 'Change it'])
        expect(within(check).getByRole('button', { name }).getAttribute('aria-disabled')).toBe(
          'true',
        );
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.getByRole('alertdialog')).toBe(check);
      expect(document.querySelector('.mg-countdown')).toBeNull();
      answer?.(json({}, 500));
    });

    it.each([
      ['refuses it', () => json({}, 500), 'Not sent. Try again in a moment.'],
      [
        'cannot be reached',
        () => Promise.reject(new TypeError('offline')),
        'Not sent. Check your connection and try again.',
      ],
    ])(
      'keeps the check with its line under the buttons and no countdown when Soirely %s',
      async (_, failed, line) => {
        const { press } = sendNew({ 'POST /api/events/ev_1/messages': failed });
        const check = await press();

        const said = await within(check).findByText(line);
        expect(said.closest('[role="alert"]')).toBeTruthy();
        expect(
          said.compareDocumentPosition(within(check).getByRole('button', { name: 'Change it' })) &
            Node.DOCUMENT_POSITION_PRECEDING,
        ).toBeTruthy();
        expect(document.querySelector('.mg-countdown')).toBeNull();

        fireEvent.click(within(check).getByRole('button', { name: 'Change it' }));
        fireEvent.click(screen.getByRole('button', { name: 'Send' }));
        expect(within(await screen.findByRole('alertdialog')).queryByText(line)).toBeNull();
      },
    );

    it('reuses the Send key on retry and gives edited words a new key', async () => {
      const { press, sent } = sendNew({ 'POST /api/events/ev_1/messages': () => json({}, 500) });
      const check = await press();
      const failure = 'Not sent. Try again in a moment.';
      const keys = () =>
        sent
          .filter(({ line }) => line === 'POST /api/events/ev_1/messages')
          .map(({ idempotencyKey }) => idempotencyKey);

      await within(check).findByText(failure);
      const [firstKey] = keys();
      expect(firstKey).toMatch(/^[\da-f-]{36}$/u);

      fireEvent.click(within(check).getByRole('button', { name: 'Send to 1 person' }));
      await within(check).findByText(failure);
      expect(keys()).toEqual([firstKey, firstKey]);

      fireEvent.click(within(check).getByRole('button', { name: 'Change it' }));
      writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Dinner starts at eight');
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      const editedCheck = await screen.findByRole('alertdialog');
      fireEvent.click(within(editedCheck).getByRole('button', { name: 'Send to 1 person' }));
      await within(editedCheck).findByText(failure);
      const [, , editedKey] = keys();
      expect(editedKey).toMatch(/^[\da-f-]{36}$/u);
      expect(editedKey).not.toBe(firstKey);
    });

    it('reuses the Send key after a fresh check changes the rates', async () => {
      let checks = 0;
      const { press, sent } = sendNew({
        'POST /api/events/ev_1/messages/check': () =>
          json({ people: 1, toldByEmail: 1, cantBeTold: [], rates: `sealed-${++checks}` }),
        'POST /api/events/ev_1/messages': () => json({}, 500),
      });
      const failure = 'Not sent. Try again in a moment.';
      const check = await press();
      await within(check).findByText(failure);

      fireEvent.click(within(check).getByRole('button', { name: 'Change it' }));
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      const freshCheck = await screen.findByRole('alertdialog');
      fireEvent.click(within(freshCheck).getByRole('button', { name: 'Send to 1 person' }));
      await within(freshCheck).findByText(failure);

      const sends = sent.filter(({ line }) => line === 'POST /api/events/ev_1/messages');
      const firstKey = sends[0]?.idempotencyKey;
      expect(firstKey).toMatch(/^[\da-f-]{36}$/u);
      expect(sends).toMatchObject([
        { body: { rates: 'sealed-1' }, idempotencyKey: firstKey },
        { body: { rates: 'sealed-2' }, idempotencyKey: firstKey },
      ]);
    });

    it('reuses the Schedule key on retry and gives a changed time a new key', async () => {
      const sent = onMessages({
        'POST /api/events/ev_1/messages/check': () =>
          json({ people: 1, toldByEmail: 1, cantBeTold: [] }),
        'POST /api/events/ev_1/messages': () => json({}, 500),
      });

      fireEvent.click(await screen.findByRole('button', { name: 'New' }));
      writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Dinner starts at seven');

      async function schedule(time: string) {
        fireEvent.click(screen.getByRole('button', { name: 'Send' }));
        fireEvent.click(
          within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Later…' }),
        );
        const dialog = within(await screen.findByRole('dialog', { name: 'When it goes' }));
        fireEvent.change(dialog.getByLabelText('Date'), { target: { value: '2030-11-15' } });
        fireEvent.change(dialog.getByLabelText('Time'), { target: { value: time } });
        fireEvent.click(dialog.getByRole('button', { name: 'Schedule' }));
        await screen.findByText('Not sent. Try again in a moment.');
      }

      await schedule('20:00');
      await schedule('20:00');
      await schedule('21:00');
      const [firstKey, retryKey, changedKey] = sent
        .filter(({ line }) => line === 'POST /api/events/ev_1/messages')
        .map(({ idempotencyKey }) => idempotencyKey);

      expect(firstKey).toMatch(/^[\da-f-]{36}$/u);
      expect(retryKey).toBe(firstKey);
      expect(changedKey).toMatch(/^[\da-f-]{36}$/u);
      expect(changedKey).not.toBe(firstKey);
    });

    it('keeps Send now’s check with its line when the press does not reach Soirely', async () => {
      onMessages({
        'GET /api/events/ev_1/messages': () =>
          json({ messages: [{ ...SCHEDULED, message: undefined, deliveries: 0, follows: null }] }),
        'GET /api/events/ev_1/messages/m_1': () =>
          json({ message: { ...SCHEDULED, deliveries: [], follows: null } }),
        'POST /api/events/ev_1/messages/m_1/check': () =>
          json({ people: 1, toldByEmail: 1, cantBeTold: [] }),
        'POST /api/events/ev_1/messages/m_1/send-now': () =>
          Promise.reject(new TypeError('offline')),
      });

      fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
      fireEvent.click(await screen.findByRole('button', { name: 'Send now' }));
      const check = await screen.findByRole('alertdialog', { name: 'Check it before it goes' });
      fireEvent.click(await within(check).findByRole('button', { name: 'Send to 1 person' }));

      expect(
        await within(check).findByText('Not sent. Check your connection and try again.'),
      ).toBeTruthy();
      expect(document.querySelector('.mg-countdown')).toBeNull();
    });
  });

  describe('a Cancel that did not stop it says so with the message (sc-134174)', () => {
    const OFFLINE = 'Not cancelled. Check your connection and try again.';
    const RETRY = 'Not cancelled. Try again in a moment.';
    const WENT = 'Not cancelled. It went before your Cancel reached Soirely.';
    const CANCELLED = 'Cancelled. Nothing was sent; your message is back in the box.';

    /** New sent into its ten seconds, `cancels` answering each Cancel in turn, and the message read as `reads` says. */
    function sendNew(
      cancels: Answer[],
      reads: { state: 'countdown' | 'sent' | 'gone'; sendsAt: string; sending?: boolean },
    ) {
      onMessages({
        'POST /api/events/ev_1/messages/check': () =>
          json({ people: 1, toldByEmail: 1, cantBeTold: [] }),
        'POST /api/events/ev_1/messages': () =>
          json({ id: 'm_nc', queued: {}, notSent: {}, goesAt: reads.sendsAt }, 202),
        'GET /api/events/ev_1/messages/m_nc': () =>
          reads.state === 'gone'
            ? json({ type: 'about:blank', title: 'Not found', status: 404 }, 404)
            : json({
                message: {
                  ...SENT,
                  id: 'm_nc',
                  ...(reads.state === 'countdown'
                    ? { deliveries: [], state: 'countdown', sendsAt: reads.sendsAt }
                    : { state: 'sent', sending: reads.sending ?? false }),
                },
              }),
        'DELETE /api/events/ev_1/messages/m_nc/countdown': (body) => {
          const next = cancels.shift();

          return next == null ? new Response(null, { status: 204 }) : next(body);
        },
      });

      return async () => {
        fireEvent.click(await screen.findByRole('button', { name: 'New' }));
        writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Dinner starts at seven');
        fireEvent.click(screen.getByRole('button', { name: 'Send' }));
        const check = await screen.findByRole('alertdialog');
        fireEvent.click(within(check).getByRole('button', { name: 'Send to 1 person' }));

        return screen.findByRole('button', { name: 'Cancel' });
      };
    }

    const offline: Answer = () => Promise.reject(new TypeError('offline'));
    const soon = () => new Date(Date.now() + 20_000).toISOString();

    it('keeps the countdown and Cancel when the Cancel does not reach Soirely, and says why with the message', async () => {
      const press = sendNew([offline], { state: 'countdown', sendsAt: soon() });
      fireEvent.click(await press());

      const line = await screen.findByText(OFFLINE);
      expect(line.closest('[role="status"]')).toBeTruthy();
      expect(line.closest('.mg-said')?.querySelector('.mg-countdown')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
      expect(screen.queryByText(CANCELLED)).toBeNull();
      expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull();
    });

    it('stops it with a second Cancel that reaches Soirely, and the line goes', async () => {
      const press = sendNew([offline], { state: 'countdown', sendsAt: soon() });
      fireEvent.click(await press());
      await screen.findByText(OFFLINE);

      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      expect(await screen.findByText(CANCELLED)).toBeTruthy();
      expect(screen.queryByText(OFFLINE)).toBeNull();
      expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(
        'Dinner starts at seven',
      );
    });

    it('says it again when another Cancel fails with the same words', async () => {
      const press = sendNew([offline, offline], { state: 'countdown', sendsAt: soon() });
      fireEvent.click(await press());
      await screen.findByText(OFFLINE);

      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(screen.queryByText(OFFLINE)).toBeNull());

      expect(await screen.findByText(OFFLINE)).toBeTruthy();
    });

    it('shows it as sent with the It went line, and nothing back in the box, when Soirely answers it has gone', async () => {
      const reads = { state: 'countdown' as const, sendsAt: soon() } as {
        state: 'countdown' | 'sent';
        sendsAt: string;
      };
      const press = sendNew(
        [
          () => {
            reads.state = 'sent';

            return json({ type: 'about:blank', title: 'Sent', status: 409, state: 'sent' }, 409);
          },
        ],
        reads,
      );
      fireEvent.click(await press());

      const line = await screen.findByText(WENT);
      await screen.findByRole('button', { name: 'Who it reached' });
      expect(line.closest('.mg-said')?.querySelector('.mg-countdown')).toBeNull();
      expect(screen.queryByText(CANCELLED)).toBeNull();
      expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull();
    });

    /** New sent, its last-second Cancel answered `sent`, then read as sent with `sending`; what the page shows and says from the Cancel on. */
    async function wentBeforeTheZero(sending: boolean) {
      const reads: { state: 'countdown' | 'sent'; sendsAt: string; sending: boolean } = {
        state: 'countdown',
        sendsAt: soon(),
        sending,
      };
      const press = sendNew(
        [
          () => {
            reads.state = 'sent';

            return json({ type: 'about:blank', title: 'Sent', status: 409, state: 'sent' }, 409);
          },
        ],
        reads,
      );
      const cancel = await press();
      const heard: string[] = [];
      const shown: string[] = [];
      const drawnUnsaid: string[] = [];
      new MutationObserver(() => {
        const said =
          document.querySelector('p.desk-unseen[role="status"]:not(.mg-keys *)')?.textContent ?? '';
        if (said !== '' && heard.at(-1) !== said) heard.push(said);
        const line = document.querySelector('.mg-stream li.mg-status')?.textContent;
        if (line != null && !heard.includes(line)) drawnUnsaid.push(line);
        const now =
          document.querySelector('.mg-sending') != null
            ? 'sending'
            : document.querySelector('.mg-receipt-words')?.textContent === 'Reached 1 of 4'
              ? 'reached'
              : null;
        if (now != null && shown.at(-1) !== now) shown.push(now);
      }).observe(document.body, { childList: true, characterData: true, subtree: true });
      fireEvent.click(cancel);

      return { heard, shown, drawnUnsaid };
    }

    it('reads Sending… with no queued line until the line is said, then who it reached, for a message that went before this screen’s 0 and is done (sc-165308)', async () => {
      const { heard, shown, drawnUnsaid } = await wentBeforeTheZero(false);

      await waitFor(() => expect(heard).toContain('Reached 1 of 4'), { timeout: 6_000 });
      await waitFor(() =>
        expect(document.querySelector('.mg-receipt-words')?.textContent).toBe('Reached 1 of 4'),
      );
      expect(shown).toEqual(['sending', 'reached']);
      expect(heard.filter((words) => /^Message queued\.|^Reached /u.test(words))).toEqual([
        'Message queued. Sending to 4 people now.',
        'Reached 1 of 4',
      ]);
      expect(drawnUnsaid).toEqual([]);
    }, 15_000);

    it('draws the queued line only as it is said, for a message that went before this screen’s 0 and is still sending (sc-165308)', async () => {
      const { heard, drawnUnsaid } = await wentBeforeTheZero(true);

      await waitFor(
        () =>
          expect(document.querySelector('.mg-stream li.mg-status')?.textContent).toBe(
            'Message queued. Sending to 4 people now.',
          ),
        { timeout: 6_000 },
      );
      expect(heard).toContain('Message queued. Sending to 4 people now.');
      expect(drawnUnsaid).toEqual([]);
    }, 15_000);

    it('says try again in a moment for any other refusal, and Cancel can be pressed again', async () => {
      const press = sendNew([() => json({}, 500)], { state: 'countdown', sendsAt: soon() });
      fireEvent.click(await press());

      expect(await screen.findByText(RETRY)).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    });

    it('reads It went once the countdown reaches 0 after a failed Cancel', async () => {
      const press = sendNew([offline], {
        state: 'countdown',
        sendsAt: new Date(Date.now() + 20_000).toISOString(),
      });
      fireEvent.click(await press());
      await screen.findByText(OFFLINE);

      vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
      vi.setSystemTime(Date.now() + 21_000);

      expect(await screen.findByText(WENT)).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
      vi.useRealTimers();
    });

    it('says It went, never to check the connection, when a Cancel’s wait ends after the countdown (sc-151896)', async () => {
      let refuse: (() => void) | undefined;
      const press = sendNew(
        [
          () =>
            new Promise<Response>((_, reject) => {
              refuse = () => reject(new TypeError('offline'));
            }),
        ],
        { state: 'countdown', sendsAt: soon() },
      );
      const cancel = await press();
      const shown: string[] = [];
      const watch = new MutationObserver(() => {
        for (const line of [OFFLINE, WENT]) if (screen.queryByText(line) != null) shown.push(line);
      });
      watch.observe(document.body, { childList: true, subtree: true, characterData: true });

      vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
      fireEvent.click(cancel);
      await waitFor(() => expect(refuse).toBeDefined());
      vi.setSystemTime(Date.now() + 21_000);
      refuse?.();

      expect(await screen.findByText(WENT)).toBeTruthy();
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull());
      watch.disconnect();
      vi.useRealTimers();

      expect(shown).not.toContain(OFFLINE);
      expect(screen.queryByText(OFFLINE)).toBeNull();
    });

    it('keeps It went in one live region as the message turns to sent, so it is said once (sc-151896)', async () => {
      let refuse: (() => void) | undefined;
      const reads = { state: 'countdown', sendsAt: soon() } as {
        state: 'countdown' | 'sent';
        sendsAt: string;
      };
      const press = sendNew(
        [
          () =>
            new Promise<Response>((_, reject) => {
              refuse = () => reject(new TypeError('offline'));
            }),
        ],
        reads,
      );
      const cancel = await press();
      const regions = new Set<Element>();
      const watch = new MutationObserver(() => {
        for (const one of document.querySelectorAll('.mg-not-cancelled')) regions.add(one);
      });
      watch.observe(document.body, { childList: true, subtree: true });

      vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
      fireEvent.click(cancel);
      await waitFor(() => expect(refuse).toBeDefined());
      vi.setSystemTime(Date.now() + 21_000);
      refuse?.();
      await screen.findByText(WENT);
      reads.state = 'sent';

      await screen.findByRole('button', { name: 'Who it reached' }, { timeout: 4_000 });
      watch.disconnect();
      vi.useRealTimers();

      expect(screen.getByText(WENT)).toBeTruthy();
      expect(regions.size).toBe(1);
    });

    it('keeps the connection line and Cancel when a Cancel’s wait ends with seconds left (sc-151896)', async () => {
      let refuse: (() => void) | undefined;
      const press = sendNew(
        [
          () =>
            new Promise<Response>((_, reject) => {
              refuse = () => reject(new TypeError('offline'));
            }),
        ],
        { state: 'countdown', sendsAt: soon() },
      );
      const cancel = await press();

      vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
      fireEvent.click(cancel);
      await waitFor(() => expect(refuse).toBeDefined());
      vi.setSystemTime(Date.now() + 5_000);
      refuse?.();

      expect(await screen.findByText(OFFLINE)).toBeTruthy();
      expect(screen.queryByText(WENT)).toBeNull();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
      vi.useRealTimers();
    });

    it('says It went once, not again when Sending… turns to who it reached', async () => {
      const reads = { state: 'countdown', sendsAt: soon() } as {
        state: 'countdown' | 'sent';
        sendsAt: string;
      };
      const press = sendNew([offline], reads);
      fireEvent.click(await press());
      await screen.findByText(OFFLINE);

      vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
      vi.setSystemTime(Date.now() + 21_000);
      const went = await screen.findByText(WENT);
      const status = went.closest('[role="status"]') as HTMLElement;
      const emptied: string[] = [];
      const watch = new MutationObserver(() => {
        if ((status.textContent ?? '') === '') emptied.push('emptied');
      });
      watch.observe(status, { childList: true, subtree: true, characterData: true });
      reads.state = 'sent';

      await screen.findByRole('button', { name: 'Who it reached' }, { timeout: 4_000 });
      watch.disconnect();
      vi.useRealTimers();

      expect(status.isConnected).toBe(true);
      expect(status.textContent).toBe(WENT);
      expect(emptied).toEqual([]);
    });

    it('shows the cancelled line when a Cancel with no answer had stopped it after all', async () => {
      const reads = { state: 'countdown', sendsAt: soon() } as {
        state: 'countdown' | 'gone';
        sendsAt: string;
      };
      const press = sendNew(
        [
          () => {
            reads.state = 'gone';

            return Promise.reject(new TypeError('offline'));
          },
        ],
        reads,
      );
      fireEvent.click(await press());

      expect(await screen.findByText(CANCELLED)).toBeTruthy();
      expect(screen.queryByText(OFFLINE)).toBeNull();
    });

    it('puts a Send now back to Scheduled with no line, focus on its Send now, when a second Cancel works', async () => {
      let message: Record<string, unknown> = { ...SCHEDULED, deliveries: [], follows: null };
      const cancels: Answer[] = [() => json({}, 500)];
      onMessages({
        'GET /api/events/ev_1/messages': () =>
          json({ messages: [{ ...SCHEDULED, message: undefined, deliveries: 0, follows: null }] }),
        'GET /api/events/ev_1/messages/m_1': () => json({ message }),
        'POST /api/events/ev_1/messages/m_1/check': () =>
          json({ people: 1, toldByEmail: 1, cantBeTold: [] }),
        'POST /api/events/ev_1/messages/m_1/send-now': () => {
          const sendsAt = soon();
          message = { ...message, state: 'countdown', sendsAt };

          return json({ sendsAt, message: message });
        },
        'DELETE /api/events/ev_1/messages/m_1/countdown': (body) => {
          const next = cancels.shift();
          if (next != null) return next(body);
          message = { ...SCHEDULED, deliveries: [], follows: null };

          return new Response(null, { status: 204 });
        },
      });

      fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
      fireEvent.click(await screen.findByRole('button', { name: 'Send now' }));
      const check = await screen.findByRole('alertdialog', { name: 'Check it before it goes' });
      fireEvent.click(await within(check).findByRole('button', { name: 'Send to 1 person' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
      await screen.findByText(RETRY);

      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Send now' })),
      );
      expect(screen.queryByText(RETRY)).toBeNull();
      expect(screen.queryByText(CANCELLED)).toBeNull();
    });

    describe('at 0, focus on Cancel goes to the message that went (sc-147622)', () => {
      const bubble = (words: string) =>
        screen
          .getAllByText(words)
          .map((one) => one.closest('.mg-bubble'))
          .find((one) => one != null) as HTMLElement;

      afterEach(() => {
        vi.useRealTimers();
      });

      it('puts focus on the message’s bubble, and keeps it there once it reads as sent', async () => {
        const reads = { state: 'countdown', sendsAt: soon() } as {
          state: 'countdown' | 'sent';
          sendsAt: string;
        };
        const press = sendNew([], reads);
        const cancel = await press();
        cancel.focus();

        vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
        vi.setSystemTime(Date.now() + 21_000);

        await waitFor(() => expect(document.activeElement).toBe(bubble('Dinner starts at seven')));
        const focused = document.activeElement;
        expect(focused?.getAttribute('tabindex')).toBe('-1');
        expect(focused?.textContent).toContain('Dinner starts at seven');

        reads.state = 'sent';
        await screen.findByRole('button', { name: 'Who it reached' }, { timeout: 4_000 });
        expect(document.activeElement).toBe(focused);
        expect((focused as HTMLElement).isConnected).toBe(true);
      });

      it('puts focus on the message that went when Soirely sent it before this device’s 0', async () => {
        const reads = { state: 'countdown', sendsAt: soon() } as {
          state: 'countdown' | 'sent';
          sendsAt: string;
        };
        const press = sendNew([offline], reads);
        const cancel = await press();
        cancel.focus();
        reads.state = 'sent';
        fireEvent.click(cancel);

        await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull());
        await waitFor(() => expect(document.activeElement).toBe(bubble('Dinner starts at seven')));
      });

      it('leaves focus where the host put it when it was not on Cancel', async () => {
        const press = sendNew([], { state: 'countdown', sendsAt: soon() });
        await press();
        const elsewhere = screen.getByRole('button', { name: 'New' });
        elsewhere.focus();

        vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
        vi.setSystemTime(Date.now() + 21_000);

        await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull());
        await new Promise((done) => setTimeout(done, 100));
        expect(document.activeElement).toBe(elsewhere);
      });

      it('still says It went after a failed Cancel, after the message takes focus', async () => {
        const press = sendNew([offline], { state: 'countdown', sendsAt: soon() });
        fireEvent.click(await press());
        await screen.findByText(OFFLINE);
        screen.getByRole('button', { name: 'Cancel' }).focus();

        vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
        vi.setSystemTime(Date.now() + 21_000);

        const went = await screen.findByText(WENT);
        const focused = bubble('Dinner starts at seven');
        expect(document.activeElement).toBe(focused);
        expect(went.closest('[role="status"]')).toBeTruthy();
        expect(
          focused.compareDocumentPosition(went) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
      });

      it('puts focus on a Send now’s message when its countdown reaches 0', async () => {
        let message: Record<string, unknown> = { ...SCHEDULED, deliveries: [], follows: null };
        onMessages({
          'GET /api/events/ev_1/messages': () =>
            json({
              messages: [{ ...SCHEDULED, message: undefined, deliveries: 0, follows: null }],
            }),
          'GET /api/events/ev_1/messages/m_1': () => json({ message }),
          'POST /api/events/ev_1/messages/m_1/check': () =>
            json({ people: 1, toldByEmail: 1, cantBeTold: [] }),
          'POST /api/events/ev_1/messages/m_1/send-now': () => {
            const sendsAt = soon();
            message = { ...message, state: 'countdown', sendsAt };

            return json({ sendsAt, message: message });
          },
        });

        fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
        fireEvent.click(await screen.findByRole('button', { name: 'Send now' }));
        const check = await screen.findByRole('alertdialog', { name: 'Check it before it goes' });
        fireEvent.click(await within(check).findByRole('button', { name: 'Send to 1 person' }));
        (await screen.findByRole('button', { name: 'Cancel' })).focus();

        vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
        vi.setSystemTime(Date.now() + 21_000);

        await waitFor(() =>
          expect(document.activeElement?.classList.contains('mg-bubble')).toBe(true),
        );
        expect(document.activeElement?.textContent).toContain(SCHEDULED.message);
      });
    });
  });

  it('counts down on its row, and the follow-up line under it counts the check, not the deliveries (sc-3963)', async () => {
    const sendsAt = new Date(Date.now() + 8_500).toISOString();
    const counting = {
      ...SENT,
      state: 'countdown',
      goes: 'countdown',
      sendsAt,
      people: 10,
      reached: 0,
      follows: null,
    };
    onMessages({
      'GET /api/events/ev_1/messages': () => json({ messages: [{ ...counting, deliveries: 0 }] }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...counting, deliveries: [] } }),
    });

    const row = await screen.findByRole('button', { name: /Dinner starts at seven/ });
    expect(row.querySelector('.desk-row-line')?.textContent).toMatch(/^Sending in (9|8)…$/u);

    fireEvent.click(row);

    expect(
      await screen.findByText(/^A follow-up goes to the same 10 guests, under the first message/),
    ).toBeTruthy();
  });

  it('schedules for Later in the event’s zone with no countdown, and refuses a time too soon (sc-3963)', async () => {
    const sent = onMessages({
      'POST /api/events/ev_1/messages/check': () =>
        json({ people: 1, toldByEmail: 1, cantBeTold: [] }),
      'POST /api/events/ev_1/messages': () =>
        json({ id: 'm_1', queued: {}, notSent: {}, goesAt: '2030-11-15T19:00:00+00:00' }, 202),
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: { ...SCHEDULED, deliveries: [], follows: null } }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Dinner starts at seven');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Later…' }),
    );

    const dialog = await screen.findByRole('dialog', { name: 'When it goes' });
    expect(within(dialog).getByText(/Lagos time \(.+\), the event’s time zone$/u)).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('Date'), { target: { value: '2020-01-01' } });
    fireEvent.change(within(dialog).getByLabelText('Time'), { target: { value: '09:00' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Schedule' }));

    expect(within(dialog).getByRole('alert').textContent).toMatch(
      /^At least 5 minutes from now, and before the event ends on .+ at 02:00\.$/u,
    );
    expect(sent.some(({ line }) => line === 'POST /api/events/ev_1/messages')).toBe(false);

    fireEvent.change(within(dialog).getByLabelText('Date'), { target: { value: '2030-11-15' } });
    fireEvent.change(within(dialog).getByLabelText('Time'), { target: { value: '20:00' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Schedule' }));

    expect(await screen.findByText(/^Goes .+20:00 Lagos time\. Who gets it/u)).toBeTruthy();
    expect(sent.find(({ line }) => line === 'POST /api/events/ev_1/messages')?.body).toEqual(
      expect.objectContaining({ goes: 'later', at: '2030-11-15T19:00:00.000Z' }),
    );
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  });

  it('lists a Scheduled message under Scheduled, and Cancel… asks first, Keep it keeping it (sc-3963)', async () => {
    const sent = onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...SCHEDULED, message: undefined, deliveries: 0, follows: null }] }),
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: { ...SCHEDULED, deliveries: [], follows: null } }),
      'POST /api/events/ev_1/messages/m_1/cancel': () => new Response(null, { status: 204 }),
    });

    const section = await screen.findByRole('region', { name: 'Scheduled' });
    const row = within(section).getByRole('button', { name: /Dinner starts at seven/ });
    expect(row.textContent).toContain('Scheduled');
    fireEvent.click(row);

    fireEvent.click(await screen.findByRole('button', { name: 'Cancel…' }));
    const ask = screen.getByRole('alertdialog', { name: 'Cancel “Dinner starts at seven”?' });
    expect(within(ask).getByText('It will not be sent, and this cannot be undone.')).toBeTruthy();
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(sent.some(({ line }) => line.endsWith('/cancel'))).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel message' }));
    await waitFor(() =>
      expect(sent.some(({ line }) => line === 'POST /api/events/ev_1/messages/m_1/cancel')).toBe(
        true,
      ),
    );
  });

  function scheduledOpen(answers: Record<string, Answer> = {}, standing = {}) {
    const message = { ...SCHEDULED, ...standing };
    const sent = onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...message, message: undefined, deliveries: 0, follows: null }] }),
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: { ...message, deliveries: [], follows: null } }),
      ...answers,
    });

    return sent;
  }

  it('edits a Scheduled message in the box and saves it with its version (sc-3963)', async () => {
    const sent = scheduledOpen({
      'PUT /api/events/ev_1/messages/m_1': () => new Response(null, { status: 204 }),
    });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));

    expect(
      screen.getByText(/^Editing\. It still goes .+ at 20:00 unless you change when\.$/u),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send now' })).toBeNull();
    const save = screen.getByRole('button', { name: 'Save' });
    const changeWhen = screen.getByRole('button', { name: 'Change when' });
    expect(save.parentElement?.className).toBe('mg-edit-ends');
    expect(save.parentElement).toBe(changeWhen.parentElement);
    expect(save.closest('.mg-tools')?.classList.contains('is-editing')).toBe(true);

    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Dinner starts at eight');
    fireEvent.click(save);

    await waitFor(() =>
      expect(sent.find(({ line }) => line === 'PUT /api/events/ev_1/messages/m_1')).toEqual({
        line: 'PUT /api/events/ev_1/messages/m_1',
        body: { subject: null, message: 'Dinner starts at eight' },
        ifMatch: '"1"',
        idempotencyKey: null,
      }),
    );
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeTruthy();
  });

  it('previews the words being edited, and saves them from the preview (sc-3963)', async () => {
    const sent = scheduledOpen({
      'GET /api/events/ev_1/messages/preview/g_ada': () =>
        json({
          guest: {
            id: 'g_ada',
            name: 'Ada Obi',
            greetAs: null,
            language: 'en',
            languageFrom: 'host',
          },
          notices: [],
        }),
      'PUT /api/events/ev_1/messages/m_1': () => new Response(null, { status: 204 }),
    });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Dinner starts at eight');
    await previewOn();

    expect(await screen.findByRole('heading', { name: 'As Ada Obi will see it' })).toBeTruthy();
    expect(screen.getByText('Dinner starts at eight', { selector: 'blockquote' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(
      'Dinner starts at eight',
    );
    await previewOn();
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(sent.find(({ line }) => line === 'PUT /api/events/ev_1/messages/m_1')?.body).toEqual({
        subject: null,
        message: 'Dinner starts at eight',
      }),
    );
  });

  it('previews a Scheduled message to chosen guests as one of them, before it has gone (sc-3963)', async () => {
    scheduledOpen(
      {
        'GET /api/events/ev_1/messages/preview/g_kwame': () =>
          json({
            guest: {
              id: 'g_kwame',
              name: 'Kwame Mensah',
              greetAs: null,
              language: 'fr',
              languageFrom: 'host',
            },
            notices: [],
          }),
      },
      { audience: 'chosen', guestIds: ['g_kwame'] },
    );

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    await previewOn();

    expect(
      await screen.findByRole('heading', { name: 'As Kwame Mensah will see it' }),
    ).toBeTruthy();
    expect(screen.queryByText(/nobody to preview it as/u)).toBeNull();
  });

  it('reads Editing. with no time while the event is paused (sc-3963)', async () => {
    scheduledOpen({}, { paused: true });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));

    expect(screen.getByText('Editing.')).toBeTruthy();
    expect(screen.queryByText(/^Editing\. It still goes/u)).toBeNull();
    expect(screen.queryByText(/^Goes /u)).toBeNull();
  });

  it.each([
    [412, { changedBy: 'Bisi Okafor' }, 'Not saved. Bisi Okafor changed this message.'],
    [409, { state: 'sent' }, 'Not saved. This message has already been sent.'],
    [409, { state: 'cancelled' }, 'Not saved. This message has been cancelled.'],
    [409, { state: 'too_late' }, 'Not saved. This message was too late to send.'],
  ])(
    'refuses a save with %s and keeps the typed text until Reload (sc-3963)',
    async (status, members, first) => {
      scheduledOpen({
        'PUT /api/events/ev_1/messages/m_1': () =>
          json({ type: 'about:blank', title: 'Refused', status, ...members }, status),
      });

      fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
      fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
      fireEvent.change(screen.getByRole('textbox', { name: 'Subject' }), {
        target: { value: 'Dinner' },
      });
      writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Dinner starts at eight');
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));

      const alert = await screen.findByRole('alert');
      expect(within(alert).getByText(first)).toBeTruthy();
      expect(
        within(alert).getByText('Your text is still here. Reload to see the message as it is now.'),
      ).toBeTruthy();
      expect((screen.getByRole('textbox', { name: 'Subject' }) as HTMLInputElement).value).toBe(
        'Dinner',
      );
      expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(
        'Dinner starts at eight',
      );

      fireEvent.click(within(alert).getByRole('button', { name: 'Reload' }));
      await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Subject' })).toBeNull());
    },
  );

  it('opens the check set to now on Send now, and goes into the ten seconds (sc-3963)', async () => {
    const sent = scheduledOpen({
      'POST /api/events/ev_1/messages/m_1/check': () =>
        json({
          people: 2,
          toldByEmail: 1,
          cantBeTold: [{ guestId: 'g_kwame', name: 'Kwame Mensah', reason: 'no_address' }],
        }),
      'POST /api/events/ev_1/messages/m_1/send-now': () => {
        const sendsAt = new Date(Date.now() + 10_000).toISOString();

        return json({
          sendsAt,
          message: { ...SCHEDULED, state: 'countdown', sendsAt, deliveries: [], follows: null },
        });
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Send now' }));

    const check = await screen.findByRole('alertdialog', { name: 'Check it before it goes' });
    expect(within(check).getByText('Sending to 2 people cannot be undone.')).toBeTruthy();
    expect(
      within(check).getByText(/^It was scheduled for .+ at 20:00\. It goes now instead\.$/u),
    ).toBeTruthy();
    fireEvent.click(within(check).getByRole('button', { name: 'Keep it scheduled' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(sent.some(({ line }) => line.endsWith('/send-now'))).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Send now' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 2 people',
      }),
    );
    await waitFor(() =>
      expect(sent.some(({ line }) => line === 'POST /api/events/ev_1/messages/m_1/send-now')).toBe(
        true,
      ),
    );
  });

  it.each([
    [
      'paused, with no Goes line and the time under the bubble',
      { paused: true },
      /^This message is waiting while the event is paused\. .+ more than 48 hours late\.$/u,
    ],
    [
      'cancelled by Soirely when the event finished',
      {
        state: 'cancelled',
        reason: 'event_finished',
        cancelledBy: null,
        endedAt: '2030-11-16T01:00:00+00:00',
      },
      /^Cancelled by Soirely at 02:00\. It was not sent\.$/u,
    ],
    [
      'not sent: too late',
      { state: 'too_late', endedAt: '2030-11-17T19:00:00+00:00' },
      /^The event was not resumed or restored within 48 hours of this message’s time\.$/u,
    ],
    [
      'matched nobody when it was due',
      { state: 'nobody_matched', endedAt: '2030-11-15T19:00:00+00:00' },
      /^At 20:00 no guest matched its conditions, so it sent nothing\.$/u,
    ],
  ])(
    'reads a scheduled message %s, with nothing to do (sc-3963)',
    async (_name, standing, line) => {
      const message = { ...SCHEDULED, ...standing };
      onMessages({
        'GET /api/events/ev_1/messages': () =>
          json({ messages: [{ ...message, message: undefined, deliveries: 0, follows: null }] }),
        'GET /api/events/ev_1/messages/m_1': () =>
          json({ message: { ...message, deliveries: [], follows: null } }),
      });

      fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));

      expect(await screen.findByText(line)).toBeTruthy();
      expect(screen.queryByText('The event finished before this message was due.') != null).toBe(
        message.reason === 'event_finished',
      );
      expect(screen.queryByText(/^Goes /u)).toBeNull();
      expect(screen.queryByRole('button', { name: /Who it reached/ })).toBeNull();
      if (message.state !== 'scheduled')
        expect(screen.queryByRole('button', { name: 'Cancel…' })).toBeNull();
    },
  );

  it('lists the message being written at the top, lit, with whom it goes to', async () => {
    onMessages();

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    const row = screen.getByRole('button', {
      name: /^New message, To all guests · not sent yet, /,
    });
    expect(row.getAttribute('aria-current')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: /All guests/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'Choose guests' }));
    expect(
      await screen.findByRole('button', {
        name: /^New message, To chosen guests · not sent yet, /,
      }),
    ).toBeTruthy();
  });

  it('refuses Done with nobody chosen, under To', async () => {
    onMessages();

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    fireEvent.click(screen.getByRole('button', { name: /All guests/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'Choose guests' }));
    await screen.findByRole('checkbox', { name: 'Ada Obi' });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    await waitFor(() => expect(screen.getByText('Choose at least one guest.')).toBeTruthy());
  });

  it('keeps New off on a Draft and says why', async () => {
    onMessages({}, { phase: 'draft', status: 'draft' });

    const add = await screen.findByRole('button', { name: 'New' });
    expect(add.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByTestId('messages-closed').textContent).toBe(
      'This event is a draft. Make it live to write to your guests.',
    );
  });

  it('says why nobody can write without messages.manage, where the composer would be', async () => {
    onMessages({}, { permissions: OWNER_PERMISSIONS.filter((one) => one !== 'messages.manage') });

    expect(
      await screen.findByText('Only someone who can change Messages can write here.'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'New' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^All guests/ })).toBeNull();
  });

  it('says why nobody can write under an open conversation without messages.manage', async () => {
    const { message: _body, deliveries, ...summary } = { ...SENT, follows: null };
    onMessages(
      {
        'GET /api/events/ev_1/messages': () =>
          json({ messages: [{ ...summary, deliveries: deliveries.length }] }),
        'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...SENT, follows: null } }),
      },
      { permissions: OWNER_PERMISSIONS.filter((one) => one !== 'messages.manage') },
    );

    fireEvent.click(await screen.findByRole('button', { name: /^Dinner starts at seven/ }));

    expect(await screen.findByRole('log', { name: /Dinner starts at seven/ })).toBeTruthy();
    expect(screen.getByText('Only someone who can change Messages can write here.')).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Write a follow-up' })).toBeNull();
  });

  it('is refused without messages.read, and hidden from the nav', async () => {
    onMessages(
      {},
      { permissions: OWNER_PERMISSIONS.filter((one) => !one.startsWith('messages.')) },
    );

    expect(await screen.findByRole('heading', { level: 1 })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Messages' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'New' })).toBeNull();
  });
});

function problem(code: string, status: number, violations?: unknown[]): Response {
  return new Response(
    JSON.stringify({ type: `https://soirely.com/errors/${code}`, title: code, status, violations }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

async function openTo(answers: Record<string, Answer> = {}) {
  const sent = onMessages(answers);

  fireEvent.click(await screen.findByRole('button', { name: 'New' }));
  fireEvent.click(screen.getByRole('button', { name: /^All guests/ }));

  return { sent, to: await screen.findByRole('dialog', { name: 'To' }) };
}

function quick(name: 'Coming' | 'Hasn’t replied'): void {
  fireEvent.click(screen.getByRole('radio', { name: new RegExp(`^${name}( \\d+)?$`, 'u') }));
}

function add(word: string, group?: string): void {
  fireEvent.click(screen.getByRole('button', { name: 'Add a condition' }));
  fireEvent.click(screen.getByRole('button', { name: word }));
  if (group != null) fireEvent.click(screen.getByRole('button', { name: group }));
}

function closeTo(): void {
  fireEvent.keyDown(document, { key: 'Escape' });
}

function chips(): string[] {
  return [...document.querySelectorAll('.mg-conds .mg-cond')].map((one) => one.textContent ?? '');
}

describe('says a message is queued only once Soirely sends it (sc-144027)', () => {
  const QUEUED_1 = 'Message queued. Sending to 1 person now.';
  const QUEUED_3 = 'Message queued. Sending to 3 people now.';
  const QUEUED = /^Message queued\./u;
  const REACHED = /^Reached /u;

  /** Every line the page's status region says from here on, in order. */
  function hearing(): string[] {
    const heard: string[] = [];
    const last = new WeakMap<Element, string>();
    new MutationObserver(() => {
      for (const region of document.querySelectorAll('p.desk-unseen[role="status"]')) {
        const words = region.textContent ?? '';
        if (words !== '' && last.get(region) !== words) heard.push(words);
        last.set(region, words);
      }
    }).observe(document.body, { childList: true, characterData: true, subtree: true });

    return heard;
  }

  /** A message whose ten seconds end soon: counting down until then, then gone to everyone. */
  function goesSoon(message: Record<string, unknown>, people: number) {
    const sendsAt = new Date(Date.now() + 1_500).toISOString();
    const at = Date.parse(sendsAt);

    return () =>
      Date.now() < at
        ? {
            ...message,
            people,
            deliveries: [],
            reached: 0,
            state: 'countdown',
            sendsAt,
            countdownShownAt: new Date(at - 10_000).toISOString(),
          }
        : { ...message, people, state: 'sent', sendsAt, sending: false };
  }

  function queuedLine(): HTMLElement | null {
    return document.querySelector('.mg-stream li.mg-status');
  }

  it('reads the list once for a burst of hub messages during a large send, and once more after the pause', async () => {
    const sent = onMessages();
    const reads = () => sent.filter(({ line }) => line === 'GET /api/events/ev_1/messages').length;
    await screen.findByRole('button', { name: 'New' });
    await waitFor(() => expect(reads()).toBe(1));
    const message = hubMessage(realtimeTopic('EventMessages', 'ev_1'));
    expect(message).toBeDefined();

    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    act(() => {
      for (let one = 0; one < 96; one++) message?.({ type: 'delivery' });
    });
    await waitFor(() => expect(reads()).toBe(2));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(reads()).toBe(2);

    await vi.advanceTimersByTimeAsync(1_100);
    await waitFor(() => expect(reads()).toBe(3));
    await vi.advanceTimersByTimeAsync(2_500);
    expect(reads()).toBe(3);
  });

  it('draws the queued line under a new message and says it once as its ten seconds end, then it goes once sent', async () => {
    const heard = hearing();
    let now: (() => Record<string, unknown>) | undefined;
    onMessages({
      'POST /api/events/ev_1/messages/check': () =>
        json({ people: 1, toldByEmail: 1, cantBeTold: [] }),
      'POST /api/events/ev_1/messages': () => {
        now = goesSoon({ ...SENT, deliveries: [SENT.deliveries[0]] }, 1);

        return json({ id: 'm_1', queued: {}, notSent: {}, goesAt: null }, 202);
      },
      'GET /api/events/ev_1/messages/m_1': () => json({ message: now?.() }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Dinner starts at seven');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 1 person',
      }),
    );
    await screen.findByRole('button', { name: 'Cancel' });
    expect(queuedLine()).toBeNull();
    expect(heard.filter((words) => QUEUED.test(words))).toEqual([]);

    await waitFor(() => expect(queuedLine()?.textContent).toBe(QUEUED_1), { timeout: 4_000 });
    expect(queuedLine()?.querySelector('svg')).not.toBeNull();
    expect(queuedLine()?.getAttribute('role')).toBeNull();
    expect(queuedLine()?.previousElementSibling?.querySelector('.mg-bubble')).not.toBeNull();
    await waitFor(() => expect(heard.filter((words) => QUEUED.test(words))).toEqual([QUEUED_1]));

    await waitFor(() => expect(queuedLine()).toBeNull(), { timeout: 4_000 });
    expect(document.querySelector('.mg-receipt-words')?.textContent).toBe('Reached 1 of 1');
    await waitFor(
      () => expect(heard.filter((words) => REACHED.test(words))).toEqual(['Reached 1 of 1']),
      {
        timeout: 4_000,
      },
    );
    expect(heard.filter((words) => QUEUED.test(words) || REACHED.test(words))).toEqual([
      QUEUED_1,
      'Reached 1 of 1',
    ]);
  });

  /** A new message sent to one person, read from the API as `held` says after its ten seconds end. */
  async function sendHeld(held: () => Record<string, unknown>) {
    const sendsAt = new Date(Date.now() + 1_500).toISOString();
    const at = Date.parse(sendsAt);
    const MESSAGE = {
      ...SENT,
      deliveries: [SENT.deliveries[0]],
      people: 1,
      sendsAt,
      countdownShownAt: new Date(at - 10_000).toISOString(),
    };
    let posted = false;
    onMessages({
      'POST /api/events/ev_1/messages/check': () =>
        json({ people: 1, toldByEmail: 1, cantBeTold: [] }),
      'POST /api/events/ev_1/messages': () => {
        posted = true;

        return json({ id: 'm_1', queued: {}, notSent: {}, goesAt: null }, 202);
      },
      'GET /api/events/ev_1/messages/m_1': () =>
        json({
          message: !posted
            ? null
            : Date.now() < at
              ? { ...MESSAGE, state: 'countdown', reached: 0, deliveries: [] }
              : { ...MESSAGE, ...held() },
        }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Dinner starts at seven');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 1 person',
      }),
    );
    await screen.findByRole('button', { name: 'Cancel' });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull(), {
      timeout: 4_000,
    });
  }

  it('reads Sending… with no queued line while Soirely has yet to send it after its 0, then draws and says the line together (sc-165308)', async () => {
    const heard = hearing();
    let releasing = false;
    const drawnUnsaid: string[] = [];
    new MutationObserver(() => {
      const line = queuedLine()?.textContent;
      if (line != null && !heard.includes(line)) drawnUnsaid.push(line);
    }).observe(document.body, { childList: true, characterData: true, subtree: true });

    await sendHeld(() =>
      releasing
        ? { state: 'sent', sending: true, reached: 0, deliveries: [] }
        : { state: 'countdown', reached: 0, deliveries: [] },
    );
    await waitFor(() =>
      expect(document.querySelector('.mg-sending')?.textContent).toBe('Sending…'),
    );
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    expect(queuedLine()).toBeNull();
    expect(heard.filter((words) => QUEUED.test(words))).toEqual([]);

    releasing = true;
    await waitFor(() => expect(queuedLine()?.textContent).toBe(QUEUED_1), { timeout: 8_000 });
    expect(heard.filter((words) => QUEUED.test(words))).toEqual([QUEUED_1]);
    expect(drawnUnsaid).toEqual([]);
    expect(queuedLine()?.querySelector('svg')).not.toBeNull();
  }, 20_000);

  it('never draws or says the queued line for a message Soirely records as never going after its 0 (sc-165308)', async () => {
    const heard = hearing();
    let held = true;
    await sendHeld(() =>
      held
        ? { state: 'countdown', reached: 0, deliveries: [] }
        : { state: 'nobody_matched', reached: 0, deliveries: [] },
    );
    expect(queuedLine()).toBeNull();
    held = false;
    await waitFor(() => expect(document.querySelector('.mg-sending')).toBeNull(), {
      timeout: 8_000,
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(queuedLine()).toBeNull();
    expect(heard.filter((words) => QUEUED.test(words))).toEqual([]);
  }, 20_000);

  it('keeps each of two messages Sending… past its own 0, and gives each its receipt once both are sent (sc-165308)', async () => {
    let releasing = false;
    const ends = new Map<string, number>();
    const BASE = { ...SENT, deliveries: [SENT.deliveries[0]], people: 1 };
    const read = (id: string, first: string) => {
      const at = ends.get(id);
      if (at == null) return null;
      const one = {
        ...BASE,
        id,
        firstLine: first,
        message: first,
        follows: id === 'm_1' ? null : 'm_1',
        sendsAt: new Date(at).toISOString(),
        countdownShownAt: new Date(at - 10_000).toISOString(),
      };

      return Date.now() < at || !releasing
        ? { ...one, state: 'countdown', reached: 0, deliveries: [] }
        : { ...one, state: 'sent', sending: false };
    };
    let posts = 0;
    onMessages({
      'POST /api/events/ev_1/messages/check': () =>
        json({ people: 1, toldByEmail: 1, cantBeTold: [] }),
      'POST /api/events/ev_1/messages': () => {
        posts += 1;
        const id = `m_${posts}`;
        ends.set(id, Date.now() + 1_500);

        return json({ id, queued: {}, notSent: {}, goesAt: null }, 202);
      },
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: read('m_1', 'Dinner starts at seven') }),
      'GET /api/events/ev_1/messages/m_2': () =>
        json({ message: read('m_2', 'Gates open at six') }),
    });
    const sending = () =>
      [...document.querySelectorAll('.mg-sending')].map((one) => one.textContent);

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Dinner starts at seven');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 1 person',
      }),
    );
    await screen.findByRole('button', { name: 'Cancel' });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull(), {
      timeout: 4_000,
    });
    await waitFor(() => expect(sending()).toEqual(['Sending…']));

    fireEvent.change(await screen.findByRole('textbox', { name: 'Write a follow-up' }), {
      target: { value: 'G' },
    });
    writeMessage(await screen.findByRole('textbox', { name: 'Message' }), 'Gates open at six');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 1 person',
      }),
    );
    await screen.findByRole('button', { name: 'Cancel' });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull(), {
      timeout: 4_000,
    });
    await waitFor(() => expect(sending()).toEqual(['Sending…', 'Sending…']));
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    expect(sending()).toEqual(['Sending…', 'Sending…']);

    releasing = true;
    await waitFor(
      () => {
        expect(sending()).toEqual([]);
        expect(
          [...document.querySelectorAll('.mg-receipt-words')].map((one) => one.textContent),
        ).toEqual(['Reached 1 of 1', 'Reached 1 of 1']);
      },
      { timeout: 12_000 },
    );
    expect(queuedLine()).toBeNull();
  }, 30_000);

  it('keeps the conversation’s stream from announcing what is added to it or changed in it', async () => {
    const { message: _body, deliveries, ...summary } = { ...SENT, follows: null };
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...summary, deliveries: deliveries.length }] }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...SENT, follows: null } }),
    });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    const stream = await screen.findByRole('log', { name: 'Dinner starts at seven' });

    expect(stream.getAttribute('aria-live')).toBe('off');
    expect(
      stream.querySelector(
        '[aria-live]:not([aria-live="off"]), [role="status"]:not(.mg-not-cancelled), [role="alert"]',
      ),
    ).toBeNull();
  });

  it('says who it reached once when a message that went on sending reads as sent, and no count so far', async () => {
    const heard = hearing();
    const sendsAt = new Date(Date.now() + 1_500).toISOString();
    const at = Date.parse(sendsAt);
    const delivered = (count: number) =>
      SENT.deliveries.slice(0, count).map((one) => ({ ...one, state: 'delivered' }));
    const FOLLOW = {
      ...SENT,
      id: 'm_2',
      firstLine: 'Gates open at six',
      message: 'Gates open at six',
      follows: 'm_1',
      people: 1,
      sendsAt,
      countdownShownAt: new Date(at - 10_000).toISOString(),
    };
    let posted = false;
    const now = () =>
      Date.now() < at
        ? { ...FOLLOW, state: 'countdown', reached: 0, deliveries: [] }
        : Date.now() < at + 1_500
          ? { ...FOLLOW, state: 'sent', sending: true, reached: 0, deliveries: [] }
          : { ...FOLLOW, state: 'sent', sending: false, reached: 1, deliveries: delivered(1) };
    const { message: _body, deliveries, ...summary } = { ...SENT, follows: null };
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...summary, deliveries: deliveries.length }] }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...SENT, follows: null } }),
      'GET /api/events/ev_1/messages/m_2': () => json({ message: posted ? now() : null }),
      'POST /api/events/ev_1/messages/check': () =>
        json({ people: 1, toldByEmail: 1, cantBeTold: [] }),
      'POST /api/events/ev_1/messages': () => {
        posted = true;

        return json({ id: 'm_2', queued: {}, notSent: {}, goesAt: null }, 202);
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Write a follow-up' }), {
      target: { value: 'G' },
    });
    writeMessage(await screen.findByRole('textbox', { name: 'Message' }), 'Gates open at six');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 1 person',
      }),
    );

    await waitFor(() => expect(heard.filter((words) => QUEUED.test(words))).toEqual([QUEUED_1]), {
      timeout: 4_000,
    });
    expect(heard.filter((words) => REACHED.test(words))).toEqual([]);
    await waitFor(
      () => expect(heard.filter((words) => REACHED.test(words))).toEqual(['Reached 1 of 1']),
      {
        timeout: 6_000,
      },
    );
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(heard.filter((words) => REACHED.test(words))).toEqual(['Reached 1 of 1']);
    expect(heard.filter((words) => /so far/u.test(words))).toEqual([]);
  }, 15_000);

  it('says it once for a follow-up under a sent message, counting the people it goes to', async () => {
    const heard = hearing();
    let now: (() => Record<string, unknown>) | undefined;
    const FOLLOW = {
      ...SENT,
      id: 'm_2',
      firstLine: 'Gates open at six',
      message: 'Gates open at six',
      follows: 'm_1',
    };
    const { message: _body, deliveries, ...summary } = { ...SENT, follows: null };
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...summary, deliveries: deliveries.length }] }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...SENT, follows: null } }),
      'GET /api/events/ev_1/messages/m_2': () => json({ message: now?.() }),
      'POST /api/events/ev_1/messages/check': () =>
        json({ people: 3, toldByEmail: 3, cantBeTold: [] }),
      'POST /api/events/ev_1/messages': () => {
        now = goesSoon(FOLLOW, 3);

        return json({ id: 'm_2', queued: {}, notSent: {}, goesAt: null }, 202);
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    const conversation = await screen.findByRole('log', { name: 'Dinner starts at seven' });
    await within(conversation).findByText('Dinner starts at seven');
    expect(queuedLine()).toBeNull();
    fireEvent.change(await screen.findByRole('textbox', { name: 'Write a follow-up' }), {
      target: { value: 'G' },
    });
    writeMessage(await screen.findByRole('textbox', { name: 'Message' }), 'Gates open at six');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 3 people',
      }),
    );

    await waitFor(() => expect(queuedLine()?.textContent).toBe(QUEUED_3), { timeout: 4_000 });
    await waitFor(() => expect(heard.filter((words) => QUEUED.test(words))).toEqual([QUEUED_3]));
    await waitFor(() => expect(queuedLine()).toBeNull(), { timeout: 4_000 });
    expect(heard.filter((words) => QUEUED.test(words))).toEqual([QUEUED_3]);
  });

  it.each([
    ['one Cancel', 1],
    ['a second Cancel while the first is on its way', 2],
  ])(
    'says nothing of it going after %s stops a follow-up under a sent message',
    async (_name, presses) => {
      const heard = hearing();
      let answer: (() => void) | undefined;
      const FOLLOW = {
        ...SENT,
        id: 'm_2',
        firstLine: 'Gates open at six',
        message: 'Gates open at six',
        state: 'countdown',
        goes: 'countdown',
        sendsAt: new Date(Date.now() + 10_000).toISOString(),
        reached: 0,
        people: 3,
        deliveries: [],
        follows: 'm_1',
      };
      const ANSWERED = { ...SENT, state: 'sent', follows: null };
      const { message: _body, deliveries, ...summary } = ANSWERED;
      onMessages({
        'GET /api/events/ev_1/messages': () =>
          json({ messages: [{ ...summary, deliveries: deliveries.length }] }),
        'GET /api/events/ev_1/messages/m_1': () => json({ message: ANSWERED }),
        'GET /api/events/ev_1/messages/m_2': () => json({ message: FOLLOW }),
        'POST /api/events/ev_1/messages/check': () =>
          json({ people: 3, toldByEmail: 3, cantBeTold: [] }),
        'POST /api/events/ev_1/messages': () =>
          json({ id: 'm_2', queued: {}, notSent: {}, goesAt: null }, 202),
        'DELETE /api/events/ev_1/messages/m_2/countdown': () =>
          new Promise<Response>((resolve) => {
            answer = () => resolve(new Response(null, { status: 204 }));
          }),
      });

      fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
      fireEvent.change(await screen.findByRole('textbox', { name: 'Write a follow-up' }), {
        target: { value: 'G' },
      });
      writeMessage(await screen.findByRole('textbox', { name: 'Message' }), 'Gates open at six');
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      fireEvent.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: 'Send to 3 people',
        }),
      );
      const conversation = await screen.findByRole('log', { name: 'Dinner starts at seven' });
      const cancel = await within(conversation).findByRole('button', { name: 'Cancel' });
      for (let press = 0; press < presses; press++) fireEvent.click(cancel);
      await waitFor(() => expect(answer).toBeDefined());
      answer?.();

      await screen.findByText('Cancelled. Nothing was sent; your message is back in the box.');
      await new Promise((resolve) => setTimeout(resolve, 400));
      expect(heard.filter((words) => QUEUED.test(words) || REACHED.test(words))).toEqual([]);
      expect(queuedLine()).toBeNull();
    },
  );

  it('says nothing of it going after Send now’s Cancel, and draws no queued line', async () => {
    const heard = hearing();
    let now: Record<string, unknown> = SCHEDULED;
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...SCHEDULED, message: undefined, deliveries: 0, follows: null }] }),
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: { ...now, deliveries: [], follows: null } }),
      'POST /api/events/ev_1/messages/m_1/check': () =>
        json({ people: 2, toldByEmail: 2, cantBeTold: [] }),
      'POST /api/events/ev_1/messages/m_1/send-now': () => {
        const sendsAt = new Date(Date.now() + 10_000).toISOString();
        now = { ...SCHEDULED, state: 'countdown', sendsAt, people: 2 };

        return json({ sendsAt, message: now });
      },
      'DELETE /api/events/ev_1/messages/m_1/countdown': () => {
        now = SCHEDULED;

        return new Response(null, { status: 204 });
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Send now' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 2 people',
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

    await screen.findByRole('button', { name: 'Send now' });
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(heard.filter((words) => QUEUED.test(words) || REACHED.test(words))).toEqual([]);
    expect(queuedLine()).toBeNull();
  });

  it('says nothing on opening a conversation of sent messages', async () => {
    const heard = hearing();
    const { message: _body, deliveries, ...summary } = { ...SENT, follows: null };
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...summary, deliveries: deliveries.length }] }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...SENT, follows: null } }),
    });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    await screen.findByRole('button', { name: /Who it reached/ });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(heard.filter((words) => QUEUED.test(words) || REACHED.test(words))).toEqual([]);
    expect(queuedLine()).toBeNull();
  });

  it.each([
    [
      'so far once any delivery is counted',
      1,
      'Sending… · Reached 1 of 1 so far',
      'Reached 1 of 1 so far',
      true,
    ],
    ['Sending… alone before any delivery is counted', 0, 'Sending…', 'Sending…', false],
  ])('reads %s, in the stream and on its row', async (_name, counted, stream, row, who) => {
    const heard = hearing();
    const SENDING = {
      ...SENT,
      follows: null,
      sending: true,
      people: 1,
      reached: counted,
      deliveries: SENT.deliveries.slice(0, counted).map((one) => ({ ...one, state: 'delivered' })),
    };
    const { message: _body, deliveries, ...summary } = SENDING;
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...summary, deliveries: deliveries.length }] }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: SENDING }),
    });

    const open = await screen.findByRole('button', { name: /Dinner starts at seven/ });
    expect(open.querySelector('.desk-row-line')?.textContent).toMatch(new RegExp(`· ${row}$`, 'u'));
    fireEvent.click(open);
    await waitFor(() => expect(document.querySelector('.mg-sending')?.textContent).toBe(stream));
    expect(queuedLine()?.textContent).toBe(QUEUED_1);
    expect(screen.queryByRole('button', { name: /Who it reached/ }) != null).toBe(who);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(heard.filter((words) => QUEUED.test(words) || /so far/u.test(words))).toEqual([]);
  });

  it('opens Who it reached while sending at none reached, its heading so far (sc-3966)', async () => {
    const SENDING = {
      ...SENT,
      follows: null,
      sending: true,
      people: 1,
      reached: 0,
      deliveries: [{ ...SENT.deliveries[0], state: 'queued' }],
    };
    const { message: _body, deliveries, ...summary } = SENDING;
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...summary, deliveries: deliveries.length }] }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: SENDING }),
    });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    await waitFor(() =>
      expect(document.querySelector('.mg-sending')?.textContent).toBe(
        'Sending… · Reached 0 of 1 so far',
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: /Who it reached/ }));

    expect(
      (await screen.findByRole('heading', { name: 'Reached 0 of 1 so far' })).textContent,
    ).toBe('Reached 0 of 1 so far');
  });

  it('keeps Who it reached open on the host’s filter as sending ends, dropping so far (sc-3966)', async () => {
    let sending = true;
    const read = () => ({
      ...SENT,
      follows: null,
      sending,
      people: 1,
      reached: sending ? 0 : 1,
      deliveries: [{ ...SENT.deliveries[0], state: sending ? 'queued' : 'delivered' }],
    });
    onMessages({
      'GET /api/events/ev_1/messages': () => {
        const { message: _body, deliveries, ...summary } = read();
        return json({ messages: [{ ...summary, deliveries: deliveries.length }] });
      },
      'GET /api/events/ev_1/messages/m_1': () => json({ message: read() }),
    });
    const filtered = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
      const chosen = screen
        .getAllByRole('menuitemradio')
        .find((one) => one.getAttribute('aria-checked') === 'true')?.textContent;
      fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
      return chosen;
    };

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Who it reached/ }));
    await screen.findByRole('heading', { name: 'Reached 0 of 1 so far', level: 2 });
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /^Reached/ }));
    expect(filtered()).toBe('Reached0');

    sending = false;
    act(() => hubMessage(realtimeTopic('EventMessages', 'ev_1'))?.({ type: 'delivery' }));

    expect(await screen.findByRole('heading', { name: 'Reached 1 of 1', level: 2 })).toBeTruthy();
    expect(filtered()).toBe('Reached1');
    expect(screen.queryByRole('log', { name: 'Dinner starts at seven' })).toBeNull();
  });
});

describe('Who gets it (sc-3957)', () => {
  it('copies a quick pick’s one condition into the message, with its chip and count', async () => {
    await openTo();

    quick('Coming');

    expect(chips()).toEqual(['Is coming']);
    expect(await screen.findByText('1 guest')).toBeTruthy();
    expect(screen.getByText('1 guest').getAttribute('role')).toBe('status');
    expect(screen.getByRole('button', { name: /^Coming · 1/ })).toBeTruthy();
  });

  it('counts again as conditions are added and removed, this message only', async () => {
    await openTo();
    quick('Hasn’t replied');
    expect(await screen.findByText('1 guest')).toBeTruthy();

    add('Is in group', 'Work');
    expect(screen.getByText('Counting…')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Guests who… · 1 guest/ })).toBeTruthy();
    expect(await screen.findByText('Nobody matches')).toBeTruthy();
    expect(screen.getByText('Changing a condition here changes this message only.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Remove condition: Is in group: Work' }));
    expect(await screen.findByText('1 guest')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'See who' }));
    expect(screen.getByRole('list', { name: 'See who' }).textContent).toBe(
      'Bisi Ade · Email address',
    );
  });

  it('names the group in the draft row of a message to conditions', async () => {
    await openTo();
    quick('Hasn’t replied');
    add('Is in group', 'Family');

    expect(
      await screen.findByRole('button', {
        name: /^New message, To Guests who… Hasn’t replied · Is in group: Family · not sent yet, /,
      }),
    ).toBeTruthy();
  });

  it('refuses Save and Send with no condition, saying why beside each', async () => {
    const { sent } = await openTo();
    fireEvent.click(screen.getByRole('radio', { name: 'Guests who…' }));

    fireEvent.click(screen.getByRole('button', { name: 'Save this audience' }));
    const why =
      'Add a condition first. With none, Guests who… matches nobody, so there is nothing to send or save.';
    expect(screen.getByRole('alert').textContent).toBe(why);

    closeTo();
    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Please reply');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect((await screen.findByRole('alert')).textContent).toBe(why);
    expect(sent.some(({ line }) => line.endsWith('/messages/check'))).toBe(false);
  });

  it('refuses Send when nobody matches', async () => {
    const { sent } = await openTo();
    quick('Coming');
    add('Is in group', 'Work');
    expect(await screen.findByText('Nobody matches')).toBeTruthy();

    closeTo();
    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Hello');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Nobody matches these conditions, so there is no one to send it to.',
    );
    expect(sent.some(({ line }) => line.endsWith('/messages/check'))).toBe(false);
  });

  it('names a deleted group on its chip and refuses Send because of it', async () => {
    await openTo();

    fireEvent.click(await screen.findByRole('radio', { name: 'School crowd' }));

    expect(chips()).toEqual(['Is in group: Old friends (deleted)']);
    expect(
      screen.getByText(
        'Old friends was deleted from this event’s groups, so this condition matches nobody.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('From your saved audience “School crowd”')).toBeTruthy();

    closeTo();
    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Hello');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Nobody matches, because Old friends was deleted. Remove that condition or choose another audience to send it.',
    );
  });

  it('sends the message’s own conditions', async () => {
    const { sent } = await openTo({
      'POST /api/events/ev_1/messages/check': () =>
        json({ people: 1, toldByEmail: 1, cantBeTold: [] }),
      'POST /api/events/ev_1/messages': () =>
        json({ id: 'm_1', queued: { email: 1 }, notSent: { email: 0 } }, 202),
    });
    quick('Coming');
    await screen.findByText('1 guest');
    closeTo();
    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'See you');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 1 person',
      }),
    );

    await waitFor(() =>
      expect(sent.find(({ line }) => line === 'POST /api/events/ev_1/messages')?.body).toEqual({
        audience: 'conditions',
        conditions: [{ type: 'coming' }],
        subject: null,
        message: 'See you',
        follows: null,
        channels: ['email'],
        goes: 'countdown',
        pressedAt: expect.any(String),
      }),
    );
  });

  it('refuses a blank, a too long, a used name and a 21st audience, then saves', async () => {
    const full = {
      ...BOOK,
      audiences: Array.from({ length: 20 }, (_, n) => ({
        id: `a_${n}`,
        name: `Audience ${n}`,
        conditions: [{ type: 'coming' }],
      })),
    };
    let answer: () => Response = () => json(full);
    const { sent } = await openTo({
      'GET /api/events/ev_1/messages/audiences': () => answer(),
      'POST /api/events/ev_1/messages/audiences': (body) =>
        json({ audience: { id: 'a_new', ...(body as object) } }, 201),
    });
    quick('Hasn’t replied');
    fireEvent.click(screen.getByRole('button', { name: 'Save this audience' }));
    const field = screen.getByRole('textbox', { name: 'Name this audience' });
    const saveIt = () => fireEvent.click(screen.getByRole('button', { name: 'Save audience' }));
    const said = () => screen.getByRole('alert').textContent;

    saveIt();
    expect(said()).toBe('Enter a name for this audience.');

    fireEvent.change(field, { target: { value: 'x'.repeat(61) } });
    expect(screen.getByText('61 of 60 characters')).toBeTruthy();
    saveIt();
    expect(said()).toBe('A saved audience’s name can be up to 60 characters.');

    fireEvent.change(field, { target: { value: 'AUDIENCE 3' } });
    saveIt();
    expect(said()).toBe('There is already a saved audience called Audience 3.');

    fireEvent.change(field, { target: { value: 'Reminder' } });
    saveIt();
    expect(said()).toBe(
      'This event has 20 saved audiences, the most it can have. Delete one to save another.',
    );
    expect(sent.some(({ line }) => line === 'POST /api/events/ev_1/messages/audiences')).toBe(
      false,
    );

    answer = () => json(BOOK);
    cleanup();
    await openTo({
      'POST /api/events/ev_1/messages/audiences': () => problem('audience_name_taken', 409),
    });
    quick('Hasn’t replied');
    fireEvent.click(screen.getByRole('button', { name: 'Save this audience' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Name this audience' }), {
      target: { value: 'Reminder' },
    });
    saveIt();
    expect((await screen.findByRole('alert')).textContent).toBe(
      'There is already a saved audience called Reminder.',
    );
  });

  it('saves the conditions under a name, and picks it', async () => {
    const { sent } = await openTo({
      'POST /api/events/ev_1/messages/audiences': (body) =>
        json({ audience: { id: 'a_new', ...(body as object) } }, 201),
    });
    quick('Hasn’t replied');
    fireEvent.click(screen.getByRole('button', { name: 'Save this audience' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Name this audience' }), {
      target: { value: ' Reminder ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save audience' }));

    const saved = await screen.findByRole('radio', { name: 'Reminder' });
    expect((saved as HTMLInputElement).checked).toBe(true);
    expect(
      sent.find(({ line }) => line === 'POST /api/events/ev_1/messages/audiences')?.body,
    ).toEqual({
      name: 'Reminder',
      conditions: [{ type: 'notReplied' }],
    });
    await waitFor(() =>
      expect(
        screen.getByText('Saved as Reminder. It is with your saved audiences, at the top of To.'),
      ).toBeTruthy(),
    );
  });

  it('renames a saved audience in place, focus back on its More actions', async () => {
    const { sent } = await openTo({
      'PATCH /api/events/ev_1/messages/audiences/a_cm': (body) =>
        json({ audience: { ...COMING_MOBILE, ...(body as object) } }),
    });

    fireEvent.click(
      await screen.findByRole('button', { name: 'More actions for Coming, with a mobile' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Rename “Coming, with a mobile”' }), {
      target: { value: 'Coming, mobiles' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('radio', { name: 'Coming, mobiles' })).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'More actions for Coming, mobiles' }),
      ),
    );
    expect(
      sent.find(({ line }) => line === 'PATCH /api/events/ev_1/messages/audiences/a_cm')?.body,
    ).toEqual({ name: 'Coming, mobiles' });
  });

  it('asks before deleting, Keep it focused, and keeps the conditions the message was picked from', async () => {
    const { sent } = await openTo({
      'DELETE /api/events/ev_1/messages/audiences/a_cm': () => new Response(null, { status: 204 }),
    });
    fireEvent.click(await screen.findByRole('radio', { name: 'Coming, with a mobile' }));
    expect(await screen.findByText('1 guest')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'More actions for Coming, with a mobile' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Delete…/ }));
    const ask = screen.getByRole('alertdialog', {
      name: 'Delete the saved audience Coming, with a mobile?',
    });
    await waitFor(() =>
      expect(document.activeElement).toBe(within(ask).getByRole('button', { name: 'Keep it' })),
    );
    fireEvent.click(within(ask).getByRole('button', { name: 'Delete saved audience' }));

    await waitFor(() =>
      expect(screen.queryByRole('radio', { name: 'Coming, with a mobile' })).toBeNull(),
    );
    expect(
      sent.some(({ line }) => line === 'DELETE /api/events/ev_1/messages/audiences/a_cm'),
    ).toBe(true);
    expect((screen.getByRole('radio', { name: 'Guests who…' }) as HTMLInputElement).checked).toBe(
      true,
    );
    expect(chips()).toEqual(['Is coming', 'Has a mobile number']);
    expect(screen.getByText('1 guest')).toBeTruthy();
  });

  it('opens on Hasn’t replied from the Guests card’s Write to them', async () => {
    onMessages({}, {}, { write: 'notReplied' });

    expect(await screen.findByRole('button', { name: /^Hasn’t replied · 1/ })).toBeTruthy();
  });

  it('says what a message to conditions was worked out to when it went', async () => {
    const TO_COMING = {
      ...SENT,
      audience: 'conditions',
      conditions: [{ type: 'coming' }, shown({ type: 'inGroup', groupId: 'grp_family' })],
      sentAt: '2030-11-10T10:00:00+01:00',
    };
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...TO_COMING, message: undefined, deliveries: 3, follows: null }] }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...TO_COMING, follows: null } }),
    });

    const row = await screen.findByRole('button', { name: /Dinner starts at seven/ });
    expect(row.textContent).toContain('To Guests who… Is coming · Is in group: Family');
    fireEvent.click(row);
    expect(
      await screen.findByText(/^Worked out at \d\d:\d\d, when it went: 4 guests\.$/u),
    ).toBeTruthy();
  });
});

describe('Write it once (sc-3960)', () => {
  function deferredResponse() {
    let reply = (_response: Response) => {};
    const promise = new Promise<Response>((resolve) => {
      reply = resolve;
    });
    return { promise, reply };
  }

  it('retries a failed guest list once per activation and restores focus after recovery', async () => {
    const list = 'GET /api/events/ev_1/messages/guests';
    const first = deferredResponse();
    const second = deferredResponse();
    const load = vi
      .fn<Answer>(() => json({ guests: GUESTS }))
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    onMessages({
      [list]: load,
      'POST /api/events/ev_1/messages/check': () =>
        json({ people: 2, toldByTexts: 1, insteadOfTexts: 0, cantBeToldByTexts: [] }),
      'GET /api/events/ev_1/messages/preview/g_ada': () => json(ADA_PREVIEW),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    const field = screen.getByRole('textbox', { name: 'Message' });
    const subject = screen.getByRole<HTMLInputElement>('textbox', { name: 'Subject' });
    const preview = screen.getByRole('button', { name: 'Preview' });
    const sms = screen.getByRole('checkbox', { name: 'SMS' });
    fireEvent.change(subject, { target: { value: 'Parking' } });
    writeMessage(field, 'Bring your ticket');
    fireEvent.click(sms);
    field.focus();
    expect(screen.queryByText(/No guests chosen yet/)).toBeNull();

    first.reply(problem('service-unavailable', 503));
    const failed = await screen.findByText('The guest list did not load.');
    const alert = screen.getByRole('alert');
    expect(alert.contains(failed)).toBe(true);
    expect(document.activeElement).toBe(field);
    expect(preview.getAttribute('aria-disabled')).toBe('true');
    const retry = within(alert).getByRole('button', { name: 'Try again' });
    retry.focus();
    fireEvent.click(retry);
    expect(retry.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(retry);
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));

    second.reply(problem('service-unavailable', 503));
    await waitFor(() => expect(retry.isConnected).toBe(false));
    const again = screen.getByRole('button', { name: 'Try again' });
    expect(document.activeElement).toBe(again);
    fireEvent.click(again);

    await waitFor(() => expect(document.activeElement).toBe(preview));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(load).toHaveBeenCalledTimes(3);
    expect(subject.value).toBe('Parking');
    expect(field.textContent).toBe('Bring your ticket');
    expect(sms.getAttribute('aria-checked')).toBe('true');
    await previewOn();
    expect(await screen.findByRole('heading', { name: 'As Ada Obi will see it' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Preview as/ }));
    expect(screen.getAllByRole('option').map((one) => one.textContent)).toEqual([
      'Ada Obi · English',
      'Kwame Mensah · French',
    ]);
  });

  it.each([false, true])('recovers to an empty list while typing: %s', async (typing) => {
    const retryLoad = deferredResponse();
    onMessages({
      'GET /api/events/ev_1/messages/guests': vi
        .fn<Answer>(() => retryLoad.promise)
        .mockReturnValueOnce(problem('service-unavailable', 503)),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    const retry = await screen.findByRole('button', { name: 'Try again' });
    retry.focus();
    fireEvent.click(retry);
    const field = screen.getByRole('textbox', { name: 'Message' });
    if (typing) {
      fireEvent.click(screen.getByRole('button', { name: /^All guests/ }));
      quick('Coming');
      closeTo();
      expect(await screen.findByRole('button', { name: 'Coming · 1' })).toBeTruthy();
      field.focus();
      writeMessage(field, 'Still composing');
    }
    retryLoad.reply(json({ guests: typing ? [GUESTS[0]] : [] }));

    await waitFor(() => expect(screen.queryByText('The guest list did not load.')).toBeNull());
    expect(screen.queryByText(/No guests chosen yet/) == null).toBe(typing);
    expect(document.activeElement).toBe(
      typing ? field : screen.getByRole('button', { name: /^All guests/ }),
    );
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Preview' }).getAttribute('aria-disabled')).toBe(
      'true',
    );
    if (typing) expect(screen.getByRole('button', { name: 'Coming · 1' })).toBeTruthy();
  });

  it('puts a token where Insert is pressed, and Send carries it as a token, not as braces', async () => {
    const sent = onMessages({
      'POST /api/events/ev_1/messages/check': () =>
        json({ people: 2, toldByEmail: 1, cantBeTold: [] }),
      'POST /api/events/ev_1/messages': () => json({ id: 'm_1', queued: { email: 1 } }, 202),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: SENT }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    const field = screen.getByRole('textbox', { name: 'Message' });
    writeMessage(field, 'Dear {name}, ');
    fireEvent.click(screen.getByRole('button', { name: 'Insert' }));
    const menu = screen.getByRole('menu', { name: 'Insert' });
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((one) => one.getAttribute('aria-label')),
    ).toEqual(['Greeting', 'Event', 'Date', 'Hosts']);
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Greeting' }));

    expect(screen.queryByRole('menu')).toBeNull();
    expect(
      within(field).getByRole('img', { name: 'Greeting, filled in for each guest' }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 2 people',
      }),
    );

    await waitFor(() =>
      expect(
        sent.find(({ line }) => line === 'POST /api/events/ev_1/messages')?.body,
      ).toMatchObject({
        message: 'Dear {name}, \uE000greeting\uE001',
      }),
    );
  });

  it('fills Date in the preview with the last day the event is still on (sc-220073)', async () => {
    onMessages(
      { 'GET /api/events/ev_1/messages/preview/g_ada': () => json(ADA_PREVIEW) },
      {
        startsAt: '2031-06-13T16:00:00+01:00',
        endsAt: '2031-06-15T00:00:00+01:00',
        timeZone: 'Europe/London',
      },
    );

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    fireEvent.click(screen.getByRole('button', { name: 'Insert' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Date' }));
    await previewOn();

    expect(
      await screen.findByText('Friday, Jun 13 – Saturday, Jun 14, 2031', {
        selector: 'blockquote',
      }),
    ).toBeTruthy();
    expect(document.querySelector('.mg-page-when')?.textContent).toBe('Fri, Jun 13 · 16:00');
  });

  it('previews as the first guest in To, A to Z, then as another, with the lines that say why', async () => {
    const sent = onMessages({
      'GET /api/events/ev_1/messages/preview/g_ada': () => json(ADA_PREVIEW),
      'GET /api/events/ev_1/messages/preview/g_kwame': () =>
        json({
          guest: {
            id: 'g_kwame',
            name: 'Kwame Mensah',
            greetAs: null,
            language: 'fr',
            languageFrom: 'chose',
          },
          notices: [],
        }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Bring a {plus one}');
    await previewOn();

    expect(await screen.findByRole('heading', { name: 'As Ada Obi will see it' })).toBeTruthy();
    expect(await screen.findByText('In English, the language you set for them.')).toBeTruthy();
    expect(screen.getByText('Bring a {plus one}', { selector: 'blockquote' })).toBeTruthy();
    const cover = (): Element | null => document.querySelector('.mg-page-cover');
    expect(cover()?.querySelector('.mg-page-when')?.textContent).toBe('Fri, Nov 15 · 18:00');
    expect(cover()?.className).toBe(`mg-page-cover today-cover is-${meshFor('ev_1')}`);
    expect(cover()?.querySelectorAll('.desk-piece[aria-hidden="true"]')).toHaveLength(3);
    expect(
      screen.getByText(
        'Anything you type in braces shows exactly as typed. To fill something in for each guest, use Insert.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByText('Nothing to fill in, so every guest gets exactly these words.'),
    ).toBeTruthy();
    expect(screen.getByText('Adaeze and Tunde: a message from Ìrè Events')).toBeTruthy();
    expect(screen.queryByText(/^Greeted as/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Preview as/ }));
    const options = screen.getAllByRole('option');
    expect(options.map((one) => one.textContent)).toEqual([
      'Ada Obi · English',
      'Kwame Mensah · French',
    ]);
    fireEvent.click(options[1] as HTMLElement);

    expect(
      await screen.findByRole('heading', { name: 'As Kwame Mensah will see it' }),
    ).toBeTruthy();
    expect(
      await screen.findByText('In French, the language they chose on their page.'),
    ).toBeTruthy();
    expect(cover()?.className).toBe(`mg-page-cover today-cover is-${meshFor('ev_1')}`);
    expect(cover()?.querySelector('.mg-page-when')?.textContent).toBe('ven. 15 nov. · 18:00');
    expect(sent.some(({ line }) => line === 'GET /api/events/ev_1/messages/preview/g_kwame')).toBe(
      true,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe('Bring a {plus one}');
  });

  it('says who the greeting reaches as, and fills it in on their page', async () => {
    onMessages({ 'GET /api/events/ev_1/messages/preview/g_ada': () => json(ADA_PREVIEW) });

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    const field = screen.getByRole('textbox', { name: 'Message' });
    writeMessage(field, 'Hello ');
    fireEvent.click(screen.getByRole('button', { name: 'Insert' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Greeting' }));
    await previewOn();

    expect(await screen.findByText('Greeted as “Auntie Ada”, their Greet as.')).toBeTruthy();
    expect(screen.getByText('Hello Auntie Ada', { selector: 'blockquote' })).toBeTruthy();
  });

  it('says it could not fill it in for Ada Obi, and Try again fills it in', async () => {
    let tries = 0;
    onMessages({
      'GET /api/events/ev_1/messages/preview/g_ada': () =>
        (tries += 1) === 1 ? json({ error: { code: 'server_error' } }, 500) : json(ADA_PREVIEW),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Hello');
    await previewOn();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('We could not fill it in for Ada Obi.');
    expect(alert.textContent).toContain('Check your connection and try again.');
    expect(screen.getByRole('heading', { name: 'As Ada Obi will see it' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Preview as/ })).toBeTruthy();

    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('In English, the language you set for them.')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(tries).toBe(2);
  });

  it('drops one who is no longer a guest from Preview as, and fills it in for the first left', async () => {
    onMessages({
      'GET /api/events/ev_1/messages/preview/g_ada': () =>
        json({ error: { code: 'not_found' } }, 404),
      'GET /api/events/ev_1/messages/preview/g_kwame': () =>
        json({
          guest: {
            id: 'g_kwame',
            name: 'Kwame Mensah',
            greetAs: null,
            language: 'fr',
            languageFrom: 'chose',
          },
          notices: [],
        }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Hello');
    await previewOn();

    expect(
      await screen.findByRole('heading', { name: 'As Kwame Mensah will see it' }),
    ).toBeTruthy();
    const line = screen.getByText(
      'Ada Obi is no longer a guest, so it is filled in for Kwame Mensah instead.',
    );
    expect(line.closest('[role=status]')).not.toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(
      await screen.findByText('In French, the language they chose on their page.'),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Preview as/ }));
    expect(screen.getAllByRole('option').map((one) => one.textContent)).toEqual([
      'Kwame Mensah · French',
    ]);
  });

  it('closes the preview when nobody is left, and says why beside Preview', async () => {
    onMessages({
      'GET /api/events/ev_1/messages/guests': () => json({ guests: [GUESTS[1]] }),
      'GET /api/events/ev_1/messages/preview/g_ada': () =>
        json({ error: { code: 'not_found' } }, 404),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Hello');
    await previewOn();

    expect(
      await screen.findByText('Ada Obi is no longer a guest, so there is nobody to preview it as.'),
    ).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /will see it$/ })).toBeNull();
    const preview = screen.getByRole('button', { name: 'Preview' });
    expect(preview.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe('Hello');
  });

  it('names the guest the host asked for when a run of 404s ends on someone left (sc-124548)', async () => {
    const bayo = { ...GUESTS[1], id: 'g_bayo', name: 'Bayo Ade', email: 'bayo@example.test' };
    const gone = () => json({ error: { code: 'not_found' } }, 404);
    onMessages({
      'GET /api/events/ev_1/messages/guests': () => json({ guests: [...GUESTS, bayo] }),
      'GET /api/events/ev_1/messages/preview/g_ada': gone,
      'GET /api/events/ev_1/messages/preview/g_bayo': gone,
      'GET /api/events/ev_1/messages/preview/g_kwame': () =>
        json({
          guest: {
            id: 'g_kwame',
            name: 'Kwame Mensah',
            greetAs: null,
            language: 'fr',
            languageFrom: 'chose',
          },
          notices: [],
        }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Hello');
    await previewOn();

    expect(
      await screen.findByText('In French, the language they chose on their page.'),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Ada Obi is no longer a guest, so it is filled in for Kwame Mensah instead.',
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Preview as/ }));
    expect(screen.getAllByRole('option').map((one) => one.textContent)).toEqual([
      'Kwame Mensah · French',
    ]);
  });

  it('names the guest the host asked for when a run of 404s ends with nobody left (sc-124548)', async () => {
    const bayo = { ...GUESTS[1], id: 'g_bayo', name: 'Bayo Ade', email: 'bayo@example.test' };
    const gone = () => json({ error: { code: 'not_found' } }, 404);
    onMessages({
      'GET /api/events/ev_1/messages/guests': () => json({ guests: [...GUESTS, bayo] }),
      'GET /api/events/ev_1/messages/preview/g_ada': gone,
      'GET /api/events/ev_1/messages/preview/g_bayo': gone,
      'GET /api/events/ev_1/messages/preview/g_kwame': gone,
    });

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Hello');
    await previewOn();

    expect(
      await screen.findByText('Ada Obi is no longer a guest, so there is nobody to preview it as.'),
    ).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /will see it$/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Preview' }).getAttribute('aria-disabled')).toBe(
      'true',
    );
  });

  it('offers no preview while nobody is in To, and says why', async () => {
    onMessages({ 'GET /api/events/ev_1/messages/guests': () => json({ guests: [] }) });

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    const preview = screen.getByRole('button', { name: 'Preview' });
    expect(
      await screen.findByText('No guests chosen yet, so there is nobody to preview it as.'),
    ).toBeTruthy();
    expect(preview.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(preview);
    expect(screen.queryByRole('heading', { name: /will see it$/ })).toBeNull();
  });
});

describe('Past too few credits (sc-114844)', () => {
  const SHORT = {
    people: 96,
    toldByEmail: 90,
    cantBeTold: [],
    toldByTexts: 20,
    cantBeToldByTexts: [],
    textsWaiting: 0,
    textsHeld: 0,
    toldByWhatsApp: 30,
    insteadOfTexts: 0,
    cantBeToldByWhatsApp: [],
    whatsAppWaiting: 0,
    whatsAppHeld: 0,
    peopleWaiting: 0,
    credits: { used: 0, after: 0 },
  };
  const MEMBER = membership({
    id: 'org_1',
    name: 'Ìrè Events',
    permissions: ['messages.read', 'messages.manage', 'guests.read'],
  });

  function short(
    held: { textsHeld?: number; whatsAppHeld?: number },
    answers: Record<string, Answer> = {},
  ) {
    return onMessages({
      'POST /api/events/ev_1/messages/check': () => json({ ...SHORT, ...held }),
      'POST /api/events/ev_1/messages': () => json({ id: 'm_1', queued: { email: 90 } }, 202),
      ...answers,
    });
  }

  async function checkWith(ticks: ('SMS' | 'WhatsApp' | 'Email')[]): Promise<HTMLElement> {
    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Dinner starts at seven');
    for (const tick of ticks) fireEvent.click(screen.getByRole('checkbox', { name: tick }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const check = await screen.findByRole('alertdialog');
    await within(check).findAllByText(/will wait for credits/);

    return check;
  }

  function sentBody(sent: ReturnType<typeof short>): unknown {
    return sent.find(({ line }) => line === 'POST /api/events/ev_1/messages')?.body;
  }

  it('sends without WhatsApp with SMS also ticked, through the ten seconds', async () => {
    const sent = short({ whatsAppHeld: 30 });
    const check = await checkWith(['SMS', 'WhatsApp']);

    const read = check.textContent ?? '';
    expect(read.indexOf('will wait for credits')).toBeLessThan(
      read.indexOf('Send without WhatsApp'),
    );
    expect(read.indexOf('Send without WhatsApp')).toBeLessThan(read.indexOf('Send to 96 people'));
    fireEvent.click(within(check).getByRole('button', { name: 'Send without WhatsApp' }));

    await waitFor(() =>
      expect(sentBody(sent)).toMatchObject({
        channels: ['email', 'sms', 'whatsapp'],
        without: ['whatsapp'],
        goes: 'countdown',
      }),
    );
  });

  it('sends without SMS when only the texts wait', async () => {
    const sent = short({ textsHeld: 20 });
    const check = await checkWith(['SMS', 'WhatsApp']);

    expect(within(check).queryByRole('button', { name: 'Send without WhatsApp' })).toBeNull();
    fireEvent.click(within(check).getByRole('button', { name: 'Send without SMS' }));

    await waitFor(() => expect(sentBody(sent)).toMatchObject({ without: ['sms'] }));
  });

  it('offers Send by email only when both wait, and no Send without with no email ticked', async () => {
    const sent = short({ textsHeld: 20, whatsAppHeld: 30 });
    const check = await checkWith(['SMS', 'WhatsApp']);

    fireEvent.click(within(check).getByRole('button', { name: 'Send by email only' }));
    await waitFor(() => expect(sentBody(sent)).toMatchObject({ without: ['sms', 'whatsapp'] }));
    cleanup();

    short({ textsHeld: 20, whatsAppHeld: 30 });
    const noEmail = await checkWith(['Email', 'SMS', 'WhatsApp']);
    expect(within(noEmail).queryByRole('button', { name: /^Send (without|by email)/ })).toBeNull();
  });

  it('offers no Send without with one paid channel the only one ticked', async () => {
    short({ whatsAppHeld: 30 });
    const check = await checkWith(['Email', 'WhatsApp']);

    expect(within(check).queryByRole('button', { name: 'Send without WhatsApp' })).toBeNull();
    expect(within(check).getByRole('button', { name: 'Send to 96 people' })).toBeTruthy();
  });

  it('returns to the message with nothing sent on Cancel in the ten seconds of a Send without', async () => {
    const sendsAt = new Date(Date.now() + 10_000).toISOString();
    const sent = short(
      { whatsAppHeld: 30 },
      {
        'POST /api/events/ev_1/messages': () =>
          json({ id: 'm_1', queued: {}, notSent: {}, goesAt: null }, 202),
        'GET /api/events/ev_1/messages/m_1': () =>
          new Promise((loaded) =>
            setTimeout(
              () =>
                loaded(json({ message: { ...SENT, deliveries: [], state: 'countdown', sendsAt } })),
              300,
            ),
          ),
        'DELETE /api/events/ev_1/messages/m_1/countdown': () => new Response(null, { status: 204 }),
      },
    );
    const check = await checkWith(['SMS', 'WhatsApp']);
    fireEvent.click(within(check).getByRole('button', { name: 'Send without WhatsApp' }));

    const cancel = await screen.findByRole('button', { name: 'Cancel' });
    await waitFor(() => expect(document.activeElement).toBe(cancel));
    fireEvent.click(cancel);

    expect(
      await screen.findByText('Cancelled. Nothing was sent; your message is back in the box.'),
    ).toBeTruthy();
    expect(sent.some(({ line }) => line === 'DELETE /api/events/ev_1/messages/m_1/countdown')).toBe(
      true,
    );
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(
      'Dinner starts at seven',
    );
    for (const ticked of ['SMS', 'WhatsApp'])
      expect(screen.getByRole('checkbox', { name: ticked }).getAttribute('aria-checked')).toBe(
        'true',
      );
  });

  it('offers Add credits, opening Plan and billing, to whoever holds billing.manage', async () => {
    short({ whatsAppHeld: 30 });
    const check = await checkWith(['WhatsApp']);

    expect(within(check).getByRole('link', { name: 'Add credits' }).getAttribute('href')).toBe(
      '/app/settings/plan-and-billing',
    );
    expect(within(check).queryByRole('button', { name: 'Ask an owner' })).toBeNull();
  });

  it.each([
    [1, 'The owner has been sent the link to Plan and billing.'],
    [2, 'The owners have been sent the link to Plan and billing.'],
  ])('asks %i owner(s) once, however often it is pressed, and says so', async (owners, words) => {
    signedInTo = MEMBER;
    const answer: { to?: (response: Response) => void } = {};
    const sent = short(
      { whatsAppHeld: 30 },
      {
        'POST /api/orgs/org_1/credit-asks': () =>
          new Promise<Response>((done) => {
            answer.to = done;
          }),
      },
    );
    const check = await checkWith(['WhatsApp']);

    expect(within(check).queryByRole('link', { name: 'Add credits' })).toBeNull();
    const ask = within(check).getByRole('button', { name: 'Ask an owner' });
    fireEvent.click(ask);
    fireEvent.click(ask);
    await waitFor(() => expect(answer.to).toBeDefined());
    answer.to?.(json({ owners }));

    const said = await within(check).findByText(words);
    expect(said.closest('[role="status"]')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(said));
    expect(within(check).queryByRole('button', { name: 'Ask an owner' })).toBeNull();
    const asks = sent.filter(({ line }) => line === 'POST /api/orgs/org_1/credit-asks');
    expect(asks.map(({ body }) => body)).toEqual([{ eventId: 'ev_1' }]);
  });

  it.each([
    ['the server failing', () => json({}, 500)],
    ['the eleventh ask in an hour', () => json({}, 429)],
    ['no owner reached', () => json({ owners: 0 })],
  ])('reads %s as not sent, and sends on the next press', async (_, failed) => {
    signedInTo = MEMBER;
    const answers = [failed, () => json({ owners: 1 })];
    short(
      { whatsAppHeld: 30 },
      { 'POST /api/orgs/org_1/credit-asks': () => (answers.shift() ?? failed)() },
    );
    const check = await checkWith(['WhatsApp']);

    fireEvent.click(within(check).getByRole('button', { name: 'Ask an owner' }));
    const notSent = await within(check).findByText('Not sent. Try again in a moment.');
    expect(notSent.closest('[role="alert"]')).toBeTruthy();

    fireEvent.click(within(check).getByRole('button', { name: 'Ask an owner' }));
    expect(
      await within(check).findByText('The owner has been sent the link to Plan and billing.'),
    ).toBeTruthy();
    expect(within(check).queryByText('Not sent. Try again in a moment.')).toBeNull();
  });

  it('offers the ways past on the Send now check of a Scheduled message, and sends without', async () => {
    signedInTo = MEMBER;
    const scheduled = { ...SCHEDULED, channels: ['email', 'sms', 'whatsapp'] };
    const sent = onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...scheduled, message: undefined, deliveries: 0, follows: null }] }),
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: { ...scheduled, deliveries: [], follows: null } }),
      'POST /api/events/ev_1/messages/m_1/check': () =>
        json({ ...SHORT, whatsAppHeld: 30, rates: 'sealed' }),
      'POST /api/events/ev_1/messages/m_1/send-now': () => {
        const sendsAt = new Date(Date.now() + 10_000).toISOString();

        return json({
          sendsAt,
          message: { ...scheduled, state: 'countdown', sendsAt, deliveries: [], follows: null },
        });
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Send now' }));
    const check = await screen.findByRole('alertdialog', { name: 'Check it before it goes' });
    await within(check).findAllByText(/will wait for credits/);

    expect(within(check).getByRole('button', { name: 'Ask an owner' })).toBeTruthy();
    fireEvent.click(within(check).getByRole('button', { name: 'Send without WhatsApp' }));

    await waitFor(() =>
      expect(
        sent.find(({ line }) => line === 'POST /api/events/ev_1/messages/m_1/send-now')?.body,
      ).toMatchObject({ without: ['whatsapp'], rates: 'sealed' }),
    );
  });

  it('leaves the message Scheduled in its row on Cancel after Send now, focus on its Send now', async () => {
    signedInTo = MEMBER;
    const scheduled = { ...SCHEDULED, channels: ['email', 'sms', 'whatsapp'] };
    let now: Record<string, unknown> = scheduled;
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...scheduled, message: undefined, deliveries: 0, follows: null }] }),
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: { ...now, deliveries: [], follows: null } }),
      'POST /api/events/ev_1/messages/m_1/check': () => json({ ...SHORT, whatsAppHeld: 30 }),
      'POST /api/events/ev_1/messages/m_1/send-now': () => {
        const sendsAt = new Date(Date.now() + 10_000).toISOString();
        now = { ...scheduled, channels: ['email', 'sms'], state: 'countdown', sendsAt };

        return json({ sendsAt, message: now });
      },
      'DELETE /api/events/ev_1/messages/m_1/countdown': () => {
        now = scheduled;

        return new Response(null, { status: 204 });
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Send now' }));
    const check = await screen.findByRole('alertdialog', { name: 'Check it before it goes' });
    await within(check).findAllByText(/will wait for credits/);
    fireEvent.click(within(check).getByRole('button', { name: 'Send without WhatsApp' }));

    const cancel = await screen.findByRole('button', { name: 'Cancel' });
    await waitFor(() => expect(document.activeElement).toBe(cancel));
    fireEvent.click(cancel);

    const sendNow = await screen.findByRole('button', { name: 'Send now' });
    await waitFor(() => expect(document.activeElement).toBe(sendNow));
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
    expect(screen.getByText(/^Goes /)).toBeTruthy();
    expect(
      screen.queryByText('Cancelled. Nothing was sent; your message is back in the box.'),
    ).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull();
  });

  it('holds Send now at one second and restores Scheduled from the Cancel answer while reads wait (sc-134137)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    signedInTo = MEMBER;
    const scheduled = { ...SCHEDULED, channels: ['email', 'sms', 'whatsapp'] };
    let now: Record<string, unknown> = scheduled;
    let answer: (() => void) | undefined;
    const sent = onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...scheduled, message: undefined, deliveries: 0, follows: null }] }),
      'GET /api/events/ev_1/messages/m_1': () => {
        const read = json({ message: { ...now, deliveries: [], follows: null } });

        return now === scheduled && answer != null ? new Promise<Response>(() => undefined) : read;
      },
      'POST /api/events/ev_1/messages/m_1/check': () => json({ ...SHORT, whatsAppHeld: 30 }),
      'POST /api/events/ev_1/messages/m_1/send-now': () => {
        const sendsAt = new Date(Date.now() + 20_000).toISOString();
        now = { ...scheduled, channels: ['email', 'sms'], state: 'countdown', sendsAt };

        return json({ sendsAt, message: now });
      },
      'DELETE /api/events/ev_1/messages/m_1/countdown': () =>
        new Promise<Response>((resolve) => {
          answer = () => {
            now = scheduled;
            resolve(json({ message: { ...scheduled, deliveries: [], follows: null } }));
          };
        }),
    });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Send now' }));
    const check = await screen.findByRole('alertdialog', { name: 'Check it before it goes' });
    await within(check).findAllByText(/will wait for credits/);
    fireEvent.click(within(check).getByRole('button', { name: 'Send without WhatsApp' }));
    const cancel = await screen.findByRole('button', { name: 'Cancel' });
    await act(() => vi.advanceTimersByTimeAsync(9_000));
    expect(screen.getAllByText('Sending in 1…')).toHaveLength(2);
    fireEvent.click(cancel);
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(screen.getAllByText('Sending in 1…')).toHaveLength(2);
    fireEvent.click(cancel);
    expect(
      sent.filter(({ line }) => line === 'DELETE /api/events/ev_1/messages/m_1/countdown'),
    ).toHaveLength(1);

    await act(async () => {
      answer?.();
    });

    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(screen.queryByText('Sending…')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Send now' }));
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel…' })).toBeTruthy();
    expect(
      within(screen.getByRole('region', { name: 'Scheduled' })).getByRole('button', {
        name: /Dinner starts at seven/,
      }),
    ).toBeTruthy();
  });

  describe('with another Scheduled message in the conversation', () => {
    const FIRST = { ...SCHEDULED, channels: ['email', 'sms', 'whatsapp'], follows: null };
    const SECOND = {
      ...FIRST,
      id: 'm_2',
      firstLine: 'Parking is behind the hall',
      message: 'Parking is behind the hall',
      goesAt: '2030-11-15T20:00:00+00:00',
      follows: 'm_1',
    };

    function twoScheduled(): void {
      signedInTo = MEMBER;
      let second: Record<string, unknown> = SECOND;
      const row = ({ message: _body, ...summary }: Record<string, unknown>) => ({
        ...summary,
        deliveries: 0,
      });
      onMessages({
        'GET /api/events/ev_1/messages': () => json({ messages: [row(SECOND), row(FIRST)] }),
        'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...FIRST, deliveries: [] } }),
        'GET /api/events/ev_1/messages/m_2': () => json({ message: { ...second, deliveries: [] } }),
        'POST /api/events/ev_1/messages/m_2/check': () => json({ ...SHORT, whatsAppHeld: 30 }),
        'POST /api/events/ev_1/messages/m_2/send-now': () => {
          const sendsAt = new Date(Date.now() + 10_000).toISOString();
          second = { ...SECOND, channels: ['email', 'sms'], state: 'countdown', sendsAt };

          return json({ sendsAt, message: second });
        },
        'DELETE /api/events/ev_1/messages/m_2/countdown': () => {
          second = SECOND;

          return new Response(null, { status: 204 });
        },
      });
    }

    async function checkOnSecond(): Promise<HTMLElement> {
      fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
      const sendNows = await screen.findAllByRole('button', { name: 'Send now' });
      expect(sendNows).toHaveLength(2);
      fireEvent.click(sendNows[1]!);
      const check = await screen.findByRole('alertdialog', { name: 'Check it before it goes' });
      await within(check).findAllByText(/will wait for credits/);

      return check;
    }

    async function focusIsOnSecondsSendNow(): Promise<void> {
      await waitFor(() => {
        const sendNows = screen.getAllByRole('button', { name: 'Send now' });
        expect(sendNows).toHaveLength(2);
        expect(document.activeElement).toBe(sendNows[1]);
      });
    }

    it('puts focus on that message’s own Send now on Cancel after Send now', async () => {
      twoScheduled();
      const check = await checkOnSecond();
      fireEvent.click(within(check).getByRole('button', { name: 'Send without WhatsApp' }));

      const cancel = await screen.findByRole('button', { name: 'Cancel' });
      await waitFor(() => expect(document.activeElement).toBe(cancel));
      fireEvent.click(cancel);

      await focusIsOnSecondsSendNow();
    });

    it('puts focus on that message’s own Send now on Keep it scheduled', async () => {
      twoScheduled();
      const check = await checkOnSecond();
      fireEvent.click(within(check).getByRole('button', { name: 'Keep it scheduled' }));

      await focusIsOnSecondsSendNow();
    });

    it('puts focus on that message’s own Send now on Escape out of the check', async () => {
      twoScheduled();
      await checkOnSecond();
      fireEvent.keyDown(document, { key: 'Escape' });

      await focusIsOnSecondsSendNow();
    });
  });

  it('shows no way past while nothing waits for credits', async () => {
    short({});
    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Dinner starts at seven');
    fireEvent.click(screen.getByRole('checkbox', { name: 'WhatsApp' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    const check = await screen.findByRole('alertdialog');
    await within(check).findByRole('button', { name: 'Send to 96 people' });

    expect(within(check).queryByRole('link', { name: 'Add credits' })).toBeNull();
    expect(within(check).queryByRole('button', { name: 'Ask an owner' })).toBeNull();
  });
});

describe('Messages by SMS (sc-3946)', () => {
  const CHECK = {
    people: 142,
    toldByEmail: 140,
    cantBeTold: [],
    toldByTexts: 39,
    cantBeToldByTexts: [
      ...Array.from({ length: 102 }, (_, index) => ({
        guestId: `g_${index}`,
        name: `Guest ${index}`,
        reason: 'no_address',
      })),
      { guestId: 'g_stop', name: 'Stopped Sam', reason: 'opted_out' },
    ],
    textsWaiting: 0,
    textsHeld: 0,
    toldByWhatsApp: 0,
    insteadOfTexts: 0,
    cantBeToldByWhatsApp: [],
    whatsAppWaiting: 0,
    whatsAppHeld: 0,
    peopleWaiting: 0,
  };

  function checksWith(over: Record<string, unknown> = {}) {
    return onMessages({
      'POST /api/events/ev_1/messages/check': () => json({ ...CHECK, ...over }),
      'POST /api/events/ev_1/messages': () => json({ id: 'm_1', queued: { email: 1 } }, 202),
    });
  }

  async function startWriting(): Promise<void> {
    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    writeMessage(screen.getByRole('textbox', { name: 'Message' }), 'Dinner starts at seven');
  }

  it('opens with Email ticked and SMS off, and says nothing of texts until SMS is ticked', async () => {
    checksWith();
    await startWriting();

    const group = screen.getByRole('group', { name: 'Let them know by' });
    expect(
      within(group).getByRole('checkbox', { name: 'Email' }).getAttribute('aria-checked'),
    ).toBe('true');
    expect(within(group).getByRole('checkbox', { name: 'SMS' }).getAttribute('aria-checked')).toBe(
      'false',
    );
    expect(screen.queryByTestId('sms-reach')).toBeNull();
  });

  it('counts SMS in the composer as soon as it is ticked, each guest once, in two parts', async () => {
    const sent = checksWith();
    await startWriting();
    fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));

    expect((await screen.findByTestId('sms-reach')).textContent).toBe(
      'SMS reaches 39 of 142 · 102 have no mobile number and 1 stopped texts',
    );
    expect(sent.find(({ line }) => line.endsWith('/messages/check'))?.body).toMatchObject({
      channels: ['email', 'sms'],
    });
  });

  it('leaves a part at 0 out and says a count of 1 in its singular', async () => {
    checksWith({
      people: 3,
      toldByTexts: 2,
      cantBeToldByTexts: [{ guestId: 'g_1', name: 'Kemi', reason: 'no_address' }],
    });
    await startWriting();
    fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));

    expect((await screen.findByTestId('sms-reach')).textContent).toBe(
      'SMS reaches 2 of 3 · 1 has no mobile number',
    );
  });

  it('sends the ticked channels, and ticking in the check counts again at once', async () => {
    const sent = checksWith();
    await startWriting();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const check = await screen.findByRole('alertdialog');
    expect(within(check).queryByTestId('sms-reach')).toBeNull();
    fireEvent.click(within(check).getByRole('checkbox', { name: 'SMS' }));

    expect(await within(check).findByTestId('sms-reach')).toBeTruthy();
    expect(
      sent.filter(({ line }) => line.endsWith('/messages/check')).map(({ body }) => body),
    ).toEqual([
      expect.objectContaining({ channels: ['email'] }),
      expect.objectContaining({ channels: ['email', 'sms'] }),
    ]);

    fireEvent.click(within(check).getByRole('button', { name: 'Send to 142 people' }));
    await waitFor(() =>
      expect(
        sent.find(({ line }) => line === 'POST /api/events/ev_1/messages')?.body,
      ).toMatchObject({
        channels: ['email', 'sms'],
      }),
    );
  });

  it('counts an open check again when a chip at the head of New message is ticked', async () => {
    const sent = checksWith();
    await startWriting();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByRole('alertdialog');

    const [head] = screen.getAllByRole('group', { name: 'Let them know by' });
    fireEvent.click(within(head as HTMLElement).getByRole('checkbox', { name: 'Email' }));

    await waitFor(() =>
      expect(
        sent.filter(({ line }) => line.endsWith('/messages/check')).at(-1)?.body,
      ).toMatchObject({ channels: [] }),
    );
  });

  it('reads who waits for the morning under the credits, and who waits for credits under that', async () => {
    checksWith({ credits: { used: 9, after: 0 }, textsWaiting: 1, textsHeld: 2 });
    await startWriting();
    fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const check = await screen.findByRole('alertdialog');
    await within(check).findByText('The text to 1 person waits until 09:00, their time.');
    const read = check.textContent ?? '';
    expect(read.indexOf('Texts use 9 credits.')).toBeLessThan(read.indexOf('waits until 09:00'));
    expect(read.indexOf('waits until 09:00')).toBeLessThan(read.indexOf('wait for credits'));
  });

  it('with nothing ticked offers Send, says Soirely tells nobody, and shows no counts', async () => {
    checksWith({ toldByEmail: 0, toldByTexts: 0, cantBeToldByTexts: [] });
    await startWriting();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Email' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const check = await screen.findByRole('alertdialog');
    expect(
      within(check).getByText(
        'Your message goes on their page. Soirely tells nobody it is there. Guests see it only if they open their page.',
      ),
    ).toBeTruthy();
    expect(within(check).queryByTestId('sms-reach')).toBeNull();
    expect(within(check).queryByRole('list')).toBeNull();
    expect(within(check).getByRole('button', { name: 'Send to 142 people' })).toBeTruthy();
  });

  it('says how many texts wait until 09:00 their time, and says nothing when none waits', async () => {
    checksWith({ textsWaiting: 3 });
    await startWriting();
    fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const check = await screen.findByRole('alertdialog');
    expect(
      await within(check).findByText('Texts to 3 people wait until 09:00, their time.'),
    ).toBeTruthy();
  });

  it('says what the texts use and what is left, Email alone using none, and says nothing when nothing is ticked', async () => {
    checksWith({ credits: { used: 31, after: 1469 }, textsHeld: 0 });
    await startWriting();
    fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const check = await screen.findByRole('alertdialog');
    expect(
      await within(check).findByText('Texts use 31 credits. Credits after sending: 1,469.'),
    ).toBeTruthy();
  });

  it('says one text uses 1 credit', async () => {
    checksWith({ credits: { used: 1, after: 1499 }, textsHeld: 0 });
    await startWriting();
    fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(
      await within(await screen.findByRole('alertdialog')).findByText(
        'Texts use 1 credit. Credits after sending: 1,499.',
      ),
    ).toBeTruthy();
  });

  it('says Email uses no credits when SMS is not ticked', async () => {
    checksWith({ credits: { used: 0, after: 1500 }, textsHeld: 0 });
    await startWriting();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const check = await screen.findByRole('alertdialog');
    expect(await within(check).findByText('Email uses no credits.')).toBeTruthy();
    expect(within(check).queryByText(/Credits after sending/)).toBeNull();
  });

  it('shows no credits line when nothing is ticked', async () => {
    checksWith({ credits: null, textsHeld: 0 });
    await startWriting();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Email' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const check = await screen.findByRole('alertdialog');
    expect(await within(check).findByText(/Send to/)).toBeTruthy();
    expect(within(check).queryByText(/credit/)).toBeNull();
  });

  it('says how many texts the credits do not cover, and leaves out the balance after', async () => {
    checksWith({ credits: { used: 31, after: 0 }, textsHeld: 3 });
    await startWriting();
    fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const check = await screen.findByRole('alertdialog');
    expect(await within(check).findByText('3 SMS messages will wait for credits.')).toBeTruthy();
    expect(within(check).getByText('Texts use 31 credits.')).toBeTruthy();
    expect(within(check).queryByText(/Credits after sending/)).toBeNull();
  });

  it('reads a text held for credits as Held: waiting for credits, and one that lapsed as Not sent: too late or stopped after 24 hours', async () => {
    const texts = {
      ...SENT,
      channels: ['sms'],
      sending: false,
      deliveries: [
        {
          guestId: 'g_held',
          name: 'Held Hana',
          channel: 'sms',
          state: 'queued',
          held: 'credits',
          reason: null,
          code: null,
          at: null,
        },
        {
          guestId: 'g_late',
          name: 'Late Leo',
          channel: 'sms',
          state: 'not_sent',
          held: null,
          reason: 'too_late',
          code: null,
          at: null,
        },
        {
          guestId: 'g_stopped',
          name: 'Stopped Sade',
          channel: 'sms',
          state: 'not_sent',
          held: null,
          reason: 'stopped_after_24h',
          code: null,
          at: null,
        },
      ],
    };
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...texts, message: undefined, deliveries: 2 }] }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: texts }),
    });

    fireEvent.click(
      (await screen.findAllByRole('button', { name: /Dinner starts at seven/ }))[0] as HTMLElement,
    );
    const senders = await screen.findByText('1 SMS message is waiting for credits.');
    expect(senders.closest('li')?.className).toBe('mg-system');
    expect(senders.closest('li')?.querySelector('svg')).not.toBeNull();
    expect(screen.queryByText(/Sending…/)).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: /Who it reached/ }));

    expect((await screen.findByText('Held Hana')).closest('li')?.textContent).toContain(
      'SMS · Held: waiting for credits',
    );
    expect(screen.getByText('Late Leo').closest('li')?.textContent).toContain(
      'SMS · Not sent: too late',
    );
    expect(screen.getByText('Late Leo').closest('li')?.textContent).not.toContain(
      'We could not send this email',
    );
    expect(screen.getByText('Stopped Sade').closest('li')?.textContent).toContain(
      'SMS · Not sent: stopped after 24 hours',
    );
  });

  it('names the email’s channel too once the send has a text', async () => {
    const line = (channel: string, state: string, reason: string | null) => ({
      guestId: 'g_both',
      name: 'Both Bola',
      channel,
      state,
      held: null,
      reason,
      code: null,
      at: null,
    });
    const both = {
      ...SENT,
      deliveries: [line('email', 'delivered', null), line('sms', 'bounced', 'no_reason_given')],
    };
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...both, message: undefined, deliveries: 2 }] }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: both }),
    });

    fireEvent.click(
      (await screen.findAllByRole('button', { name: /Dinner starts at seven/ }))[0] as HTMLElement,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Who it reached/ }));

    const person = (await screen.findByText('Both Bola')).closest('li');
    expect(
      [...(person?.querySelectorAll('.mg-person-lines li') ?? [])].map((one) => one.textContent),
    ).toEqual(['Email · Delivered', 'SMS · Failed · No reason given']);
    expect(screen.getByRole('heading', { name: 'Reached 1 of 1' })).toBeTruthy();
  });

  it('sets Sending… beside the channel’s name in secondary ink, as the demo’s sentReached does, and a held text in the name', async () => {
    const line = (channel: string, state: string, held: string | null) => ({
      guestId: 'g_both',
      name: 'Both Bola',
      channel,
      state,
      held,
      reason: null,
      code: null,
      at: null,
    });
    const both = {
      ...SENT,
      deliveries: [line('email', 'queued', null), line('sms', 'queued', 'credits')],
    };
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...both, message: undefined, deliveries: 2 }] }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: both }),
    });

    fireEvent.click(
      (await screen.findAllByRole('button', { name: /Dinner starts at seven/ }))[0] as HTMLElement,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Who it reached/ }));

    const lines = [
      ...((await screen.findByText('Both Bola'))
        .closest('li')
        ?.querySelectorAll('.mg-person-lines li') ?? []),
    ];
    expect(lines.map((one) => one.textContent)).toEqual([
      'Email · Sending…',
      'SMS · Held: waiting for credits',
    ]);
    expect(lines.map((one) => one.querySelector('strong')?.textContent)).toEqual([
      'Email',
      'SMS · Held: waiting for credits',
    ]);
  });

  it.each([
    [['sms'], 'SMS'],
    [['email', 'sms'], 'Email and SMS'],
    [[], null],
  ])('names the ways a message went in its row: %j', async (channels, words) => {
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...SENT, channels, message: undefined, deliveries: 1 }] }),
    });

    const [row] = await screen.findAllByRole('button', { name: /Dinner starts at seven/ });
    expect(row?.querySelector('.desk-row-line')?.textContent).toBe(
      ['To all guests', 'Folake Adeyemi', words, 'Reached 1 of 1']
        .filter((one) => one != null)
        .join(' · '),
    );
  });

  it.each([
    ['a delivered text', 'delivered', null, null, 'SMS · Delivered'],
    ['a sent text', 'sent', null, null, 'SMS · Sent'],
    ['30005', 'bounced', 'number_not_in_use', '30005', 'SMS · Failed · Number not in use (30005)'],
    [
      '30006',
      'bounced',
      'number_cannot_receive_texts',
      '30006',
      'SMS · Failed · Number cannot receive texts (30006)',
    ],
    ['30003', 'bounced', 'phone_off', '30003', 'SMS · Failed · Phone off or out of signal (30003)'],
    [
      '30007',
      'bounced',
      'blocked_by_network',
      '30007',
      'SMS · Failed · Blocked by their network (30007)',
    ],
    [
      'a code with no words',
      'bounced',
      'no_reason_given',
      '30008',
      'SMS · Failed · No reason given (30008)',
    ],
    ['no code', 'bounced', 'no_reason_given', null, 'SMS · Failed · No reason given'],
    ['tried with no answer', 'bounced', null, null, 'SMS · Failed · No reason given'],
    ['never handed over', 'not_sent', 'failed', null, 'SMS · Failed · No reason given'],
    [
      'refused on hand-over',
      'not_sent',
      'provider_blocked',
      '21610',
      'SMS · Failed · No reason given (21610)',
    ],
    ['stopped texts', 'not_sent', 'opted_out', null, 'SMS · Not sent · Stopped texts'],
    ['no number', 'not_sent', 'no_address', null, 'SMS · No phone number'],
  ])('words a text’s line in Who it reached: %s', async (_case, state, reason, code, line) => {
    const texts = {
      ...SENT,
      channels: ['sms'],
      deliveries: [
        {
          guestId: 'g_text',
          name: 'Texted Tobi',
          channel: 'sms',
          state,
          held: null,
          reason,
          code,
          at: null,
        },
      ],
    };
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...texts, message: undefined, deliveries: 1 }] }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: texts }),
    });

    fireEvent.click(
      (await screen.findAllByRole('button', { name: /Dinner starts at seven/ }))[0] as HTMLElement,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Who it reached/ }));

    const person = (await screen.findByText('Texted Tobi')).closest('li');
    expect(person?.querySelector('.mg-person-lines li')?.textContent).toBe(line);
  });

  it('names as can’t be told only guests no ticked channel reaches, each channel’s reason after the name', async () => {
    checksWith({
      cantBeTold: [
        {
          guestId: 'g_zed',
          name: 'Zed Nobody',
          reason: 'no_address',
          reasons: [
            { channel: 'email', reason: 'no_address' },
            { channel: 'sms', reason: 'no_address' },
          ],
        },
      ],
    });
    await startWriting();
    fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const check = await screen.findByRole('alertdialog');
    await within(check).findByTestId('sms-reach');
    expect(within(check).getByText('Zed Nobody · No email address · No phone number')).toBeTruthy();
    expect(within(check).queryByText(/Kemi/u)).toBeNull();
  });

  it('lists can’t be told with SMS alone, and keeps a ticked channel with nobody in the told line', async () => {
    checksWith({
      toldByEmail: 0,
      cantBeTold: [
        {
          guestId: 'g_ada',
          name: 'Ada Obi',
          reason: 'no_address',
          reasons: [{ channel: 'sms', reason: 'no_address' }],
        },
      ],
    });
    await startWriting();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Email' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const check = await screen.findByRole('alertdialog');
    expect(await within(check).findByText('Ada Obi · No phone number')).toBeTruthy();
  });

  it('says a reason two channels share once', async () => {
    checksWith({
      cantBeTold: [
        {
          guestId: 'g_dayo',
          name: 'Dayo Bello',
          reason: 'no_address',
          reasons: [
            { channel: 'email', reason: 'no_address' },
            { channel: 'sms', reason: 'no_address' },
            { channel: 'whatsapp', reason: 'no_address' },
          ],
          smsOff: false,
        },
      ],
    });
    await startWriting();
    fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'WhatsApp' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const check = await screen.findByRole('alertdialog');
    expect(
      await within(check).findByText('Dayo Bello · No email address · No phone number'),
    ).toBeTruthy();
  });

  it('ends the why with SMS is off where a text would have reached them, and counts them with Email ticked', async () => {
    const noEmail = (guestId: string, name: string, smsOff: boolean) => ({
      guestId,
      name,
      reason: 'no_address',
      reasons: [{ channel: 'email', reason: 'no_address' }],
      smsOff,
    });
    checksWith({
      cantBeTold: [noEmail('g_bisi', 'Bisi Ade', true), noEmail('g_femi', 'Femi Ola', false)],
    });
    await startWriting();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const check = await screen.findByRole('alertdialog');
    expect(await within(check).findByText('SMS is off, so 1 more can’t be told.')).toBeTruthy();
    expect(within(check).getByText('Bisi Ade · No email address · SMS is off')).toBeTruthy();
    expect(within(check).getByText('Femi Ola · No email address')).toBeTruthy();
  });

  it('lists See all A to Z in the reader’s language', async () => {
    checksWith({
      cantBeTold: ['Zara Okafor', 'Émile Adeyemi', 'Ade Nair'].map((name, index) => ({
        guestId: `g_${index}`,
        name,
        reason: 'no_address',
        reasons: [{ channel: 'email', reason: 'no_address' }],
        smsOff: false,
      })),
    });
    await startWriting();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const check = await screen.findByRole('alertdialog');
    fireEvent.click(await within(check).findByRole('button', { name: 'See all 3' }));

    expect(Array.from(check.querySelectorAll('.mg-all-name'), (name) => name.textContent)).toEqual([
      'Ade Nair',
      'Émile Adeyemi',
      'Zara Okafor',
    ]);
  });

  it('shows no wait line when no text waits', async () => {
    checksWith({ textsWaiting: 0 });
    await startWriting();
    fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const check = await screen.findByRole('alertdialog');
    await within(check).findByTestId('sms-reach');
    expect(check.textContent).not.toMatch(/wait until|go now/u);
  });

  it('shows the SMS card with that guest’s own count in its head, and the first-text line', async () => {
    onMessages({
      'GET /api/events/ev_1/messages/preview/g_ada': () =>
        json({
          guest: {
            id: 'g_ada',
            name: 'Ada Obi',
            greetAs: null,
            language: 'en',
            languageFrom: 'host',
          },
          notices: [
            { channel: 'email', subject: 'A message', text: 'Dear Ada,' },
            {
              channel: 'sms',
              subject: null,
              text: 'Funmi: a new message about Dinner. Read it here: https://x/i/…\nReply STOP to opt out.',
              parts: 1,
              unicode: false,
              characters: 159,
              firstText: true,
            },
          ],
        }),
    });
    await startWriting();
    fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));
    await previewOn();

    expect((await screen.findByTestId('sms-head')).textContent).toBe(
      'SMS · 1 part · GSM-7 · 159 characters',
    );
    expect(
      screen.getByText(/Their first text from .*, so it ends with how to stop texts\./u),
    ).toBeTruthy();
    const words = screen.getByText(/Reply STOP to opt out\./u);
    expect(words.textContent).toContain('\nReply STOP to opt out.');
    expect(words.className).toContain('mg-sms-bubble');
  });

  it('counts Unicode and plurals in the SMS card head', async () => {
    onMessages({
      'GET /api/events/ev_1/messages/preview/g_ada': () =>
        json({
          guest: {
            id: 'g_ada',
            name: 'Ada Obi',
            greetAs: null,
            language: 'en',
            languageFrom: 'host',
          },
          notices: [
            {
              channel: 'sms',
              subject: null,
              text: 'Adéọlá: a text',
              parts: 2,
              unicode: true,
              characters: 71,
              firstText: false,
            },
          ],
        }),
    });
    await startWriting();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Email' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));
    await previewOn();

    expect((await screen.findByTestId('sms-head')).textContent).toBe(
      'SMS · 2 parts · Unicode · 71 characters',
    );
    expect(screen.queryByText(/Their first text/u)).toBeNull();
  });

  describe('by WhatsApp (sc-110578)', () => {
    const cant = (count: number, reason: string, from = 0) =>
      Array.from({ length: count }, (_, index) => ({
        guestId: `g_${reason}_${from + index}`,
        name: `Guest ${from + index}`,
        reason,
      }));
    const REACH = {
      toldByWhatsApp: 12,
      cantBeToldByWhatsApp: [
        ...cant(98, 'no_address'),
        ...cant(2, 'opted_out'),
        ...cant(30, 'no_whatsapp_consent'),
      ],
    };

    it('offers WhatsApp unticked beside Email and SMS, and says whom it reaches once ticked', async () => {
      checksWith(REACH);
      await startWriting();

      const chip = within(screen.getByRole('group', { name: 'Let them know by' })).getByRole(
        'checkbox',
        { name: 'WhatsApp' },
      );
      expect(chip.getAttribute('aria-checked')).toBe('false');
      expect(screen.queryByTestId('whatsapp-reach')).toBeNull();

      fireEvent.click(chip);

      expect((await screen.findByTestId('whatsapp-reach')).textContent).toBe(
        'WhatsApp reaches 12 of 142 · 98 have no mobile number, 2 stopped WhatsApp and 30 haven’t agreed to WhatsApp',
      );
    });

    it('gives each part of the reach line in its singular for a count of 1', async () => {
      checksWith({
        toldByWhatsApp: 12,
        cantBeToldByWhatsApp: [
          ...cant(1, 'no_address'),
          ...cant(1, 'opted_out', 1),
          ...cant(1, 'no_whatsapp_consent', 2),
        ],
      });
      await startWriting();
      fireEvent.click(screen.getByRole('checkbox', { name: 'WhatsApp' }));

      expect((await screen.findByTestId('whatsapp-reach')).textContent).toBe(
        'WhatsApp reaches 12 of 142 · 1 has no mobile number, 1 stopped WhatsApp and 1 hasn’t agreed to WhatsApp',
      );
    });

    it('counts WhatsApp in the check, with its credits and the messages they do not cover', async () => {
      checksWith({ ...REACH, credits: { used: 13, after: 0 }, whatsAppHeld: 2 });
      await startWriting();
      fireEvent.click(screen.getByRole('checkbox', { name: 'WhatsApp' }));
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));

      const check = await screen.findByRole('alertdialog');
      expect(
        await within(check).findByText('Soirely tells them it is there by email and WhatsApp.', {
          exact: false,
        }),
      ).toBeTruthy();
      expect(within(check).getByText('WhatsApp messages use 13 credits.')).toBeTruthy();
      const either = within(check).getByText('Email goes either way.');
      const waits = within(check).getByText('2 WhatsApp messages will wait for credits.');
      expect(either.compareDocumentPosition(waits) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(within(check).queryByText(/Credits after sending/)).toBeNull();
    });

    it('says nothing of email going either way when email is not ticked', async () => {
      checksWith({ ...REACH, credits: { used: 13, after: 0 }, whatsAppHeld: 2 });
      await startWriting();
      fireEvent.click(screen.getByRole('checkbox', { name: 'Email' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'WhatsApp' }));
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));

      const check = await screen.findByRole('alertdialog');
      expect(
        await within(check).findByText('2 WhatsApp messages will wait for credits.'),
      ).toBeTruthy();
      expect(within(check).queryByText('Email goes either way.')).toBeNull();
    });

    it.each([
      { ticked: ['WhatsApp'], whatsAppHeld: 4, textsHeld: 0 },
      { ticked: ['SMS'], whatsAppHeld: 0, textsHeld: 3 },
      { ticked: ['WhatsApp', 'SMS'], whatsAppHeld: 4, textsHeld: 3 },
    ])(
      'at a balance of 0 with $ticked ticked, shows the wait lines and no credits used line',
      async ({ ticked, whatsAppHeld, textsHeld }) => {
        checksWith({ ...REACH, credits: { used: 0, after: 0 }, whatsAppHeld, textsHeld });
        await startWriting();
        for (const channel of ticked)
          fireEvent.click(screen.getByRole('checkbox', { name: channel }));
        fireEvent.click(screen.getByRole('button', { name: 'Send' }));

        const check = await screen.findByRole('alertdialog');
        expect(await within(check).findAllByText(/will wait for credits\./)).toHaveLength(
          ticked.length,
        );
        expect(within(check).queryByText(/use \d+ credits?/)).toBeNull();
        expect(within(check).queryByText(/Credits after sending/)).toBeNull();
      },
    );

    it('says texts and WhatsApp messages share the credits, and which wait for 09:00', async () => {
      checksWith({
        ...REACH,
        toldByTexts: 39,
        credits: { used: 52, after: 1448 },
        textsWaiting: 3,
        whatsAppWaiting: 1,
        peopleWaiting: 4,
      });
      await startWriting();
      fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'WhatsApp' }));
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));

      const check = await screen.findByRole('alertdialog');
      expect(
        await within(check).findByText(
          'Texts and WhatsApp messages use 52 credits. Credits after sending: 1,448.',
        ),
      ).toBeTruthy();
      expect(
        within(check).getByText(
          'Texts and WhatsApp messages to 4 people wait until 09:00, their time.',
        ),
      ).toBeTruthy();
      expect(within(check).queryByText(/^Texts to|^The WhatsApp message to/u)).toBeNull();
    });

    it('says how many WhatsApp tells instead of SMS, under the chips and in the check, and counts SMS without them (sc-3954)', async () => {
      checksWith({
        ...REACH,
        toldByWhatsApp: 3,
        toldByTexts: 28,
        insteadOfTexts: 3,
        cantBeToldByTexts: [],
        people: 31,
        credits: { used: 39, after: 1461 },
      });
      await startWriting();
      fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));
      expect(screen.queryByTestId('instead-of-sms')).toBeNull();
      fireEvent.click(screen.getByRole('checkbox', { name: 'WhatsApp' }));

      expect((await screen.findByTestId('instead-of-sms')).textContent).toBe(
        '3 by WhatsApp instead of SMS',
      );
      expect(screen.getByTestId('sms-reach').textContent).toBe('SMS reaches 31 of 31');

      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      const check = await screen.findByRole('alertdialog');
      expect(await within(check).findByText('3 by WhatsApp instead of SMS')).toBeTruthy();
      expect(within(check).getByText(/^SMS · 28$/u)).toBeTruthy();
      expect(
        within(check).getByText(
          'Texts and WhatsApp messages use 39 credits. Credits after sending: 1,461.',
        ),
      ).toBeTruthy();
    });

    it('says nothing of WhatsApp instead of SMS when WhatsApp takes nobody’s text', async () => {
      checksWith({ ...REACH, toldByTexts: 39, insteadOfTexts: 0 });
      await startWriting();
      fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'WhatsApp' }));

      expect(await screen.findByTestId('whatsapp-reach')).toBeTruthy();
      expect(screen.queryByTestId('instead-of-sms')).toBeNull();
    });

    it('counts one person waiting by text or WhatsApp in the singular', async () => {
      checksWith({
        ...REACH,
        toldByTexts: 1,
        textsWaiting: 1,
        whatsAppWaiting: 1,
        peopleWaiting: 1,
      });
      await startWriting();
      fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'WhatsApp' }));
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));

      const check = await screen.findByRole('alertdialog');
      expect(
        await within(check).findByText(
          'Messages to 1 person by text or WhatsApp wait until 09:00, their time.',
        ),
      ).toBeTruthy();
    });

    it('shows the approved template with its button in What Soirely sends', async () => {
      onMessages({
        'GET /api/events/ev_1/messages/preview/g_ada': () =>
          json({
            guest: {
              id: 'g_ada',
              name: 'Ada Obi',
              greetAs: null,
              language: 'en',
              languageFrom: 'host',
            },
            notices: [
              {
                channel: 'whatsapp',
                subject: null,
                text: 'Funmi Adeyemi sent you a new message about Dinner.',
                button: 'Read it',
              },
            ],
          }),
      });
      await startWriting();
      fireEvent.click(screen.getByRole('checkbox', { name: 'Email' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'WhatsApp' }));
      await previewOn();

      expect((await screen.findByTestId('whatsapp-head')).textContent).toBe(
        'WhatsApp · the approved template',
      );
      expect(screen.getByText('Funmi Adeyemi sent you a new message about Dinner.')).toBeTruthy();
      expect(screen.getByText('Read it')).toBeTruthy();
    });

    it('reads each WhatsApp receipt and why one was not sent in Who it reached', async () => {
      const line = (guestId: string, name: string, state: string, reason: string | null) => ({
        guestId,
        name,
        channel: 'whatsapp',
        state,
        held: null,
        reason,
        code: null,
        at: '2030-10-29T18:24:00+00:00',
        address: '+15550100',
      });
      const sent = {
        ...SENT,
        channels: ['whatsapp'],
        deliveries: [
          line('g_sent', 'Sent Sade', 'sent', null),
          line('g_came', 'Delivered Dayo', 'delivered', null),
          line('g_read', 'Read Rae', 'read', null),
          line('g_fail', 'Failed Fola', 'bounced', null),
          line('g_stop', 'Stopped Sam', 'not_sent', 'opted_out'),
          line('g_none', 'Nobody Ngozi', 'not_sent', 'no_whatsapp_consent'),
          line('g_us', 'Usa Uche', 'not_sent', 'us_number'),
          line('g_phone', 'Phoneless Pat', 'not_sent', 'no_address'),
          line('g_late', 'Lapsed Lola', 'not_sent', 'too_late'),
          line('g_tried', 'Tried Tunde', 'not_sent', 'failed'),
          line('g_bare', 'Bare Bisi', 'not_sent', null),
          line('g_mail', 'Mailish Mo', 'not_sent', 'bouncing'),
        ],
      };
      onMessages({
        'GET /api/events/ev_1/messages': () =>
          json({ messages: [{ ...sent, message: undefined, deliveries: 12 }] }),
        'GET /api/events/ev_1/messages/m_1': () => json({ message: sent }),
      });

      fireEvent.click(
        (
          await screen.findAllByRole('button', { name: /Dinner starts at seven/ })
        )[0] as HTMLElement,
      );
      fireEvent.click(await screen.findByRole('button', { name: /Who it reached/ }));
      fireEvent.click(await screen.findByRole('button', { name: 'Filter' }));
      fireEvent.click(await screen.findByRole('menuitemradio', { name: /^Everyone/ }));

      const row = async (name: string) =>
        (await screen.findByText(name)).closest('li')?.querySelector('.mg-person-lines')
          ?.textContent;
      expect(await row('Sent Sade')).toMatch(/WhatsApp · Sent · \S/);
      expect(await row('Delivered Dayo')).toMatch(/WhatsApp · Delivered · \S/);
      expect(await row('Read Rae')).toMatch(/WhatsApp · Read · \S/);
      expect(await row('Failed Fola')).toMatch(/WhatsApp · Failed$/);
      expect(screen.queryByText(/\+15550100/)).toBeNull();
      expect(await row('Stopped Sam')).toMatch(/WhatsApp · Not sent · Stopped WhatsApp$/);
      expect(await row('Nobody Ngozi')).toMatch(
        /WhatsApp · Not sent · Has not agreed to WhatsApp$/,
      );
      expect(await row('Usa Uche')).toMatch(/WhatsApp · Not sent · Has a US number$/);
      expect(await row('Phoneless Pat')).toMatch(/WhatsApp · No phone number$/);
      const noContact = screen.getByRole('region', { name: 'No email or phone · 1' });
      const cantBeTold = screen.getByRole('region', { name: 'Can’t be told · 2' });
      expect(within(noContact).getByText('Phoneless Pat')).toBeTruthy();
      expect(within(cantBeTold).getByText('Nobody Ngozi')).toBeTruthy();
      expect(within(cantBeTold).getByText('Usa Uche')).toBeTruthy();
      expect(
        noContact.compareDocumentPosition(cantBeTold) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(screen.getByText(/1 no email or phone · 2 can’t be told/u)).toBeTruthy();
      expect(await row('Lapsed Lola')).toMatch(/WhatsApp · Not sent: too late$/);
      expect(await row('Tried Tunde')).toMatch(/WhatsApp · Failed$/);
      expect(await row('Bare Bisi')).toMatch(/WhatsApp · Failed$/);
      expect(await row('Mailish Mo')).toMatch(/WhatsApp · Failed$/);
      for (const name of ['Failed Fola', 'Tried Tunde', 'Bare Bisi', 'Mailish Mo']) {
        expect(
          (await screen.findByText(name)).closest('li')?.querySelector('.mg-mark')?.className,
        ).toBe('mg-mark is-bounced');
      }
      expect(screen.queryByText(/We could not send this email|Address is bouncing/)).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
      fireEvent.click(screen.getByRole('menuitemradio', { name: /^Can’t be told/ }));
      expect(screen.queryByText('Phoneless Pat')).toBeNull();
      expect(screen.getByText('Usa Uche')).toBeTruthy();
    });
  });
});

const STOP_LEAD =
  'Not sent. Soirely stopped messages from Ìrè Events, so nothing was queued and no credits were used.';
const stoppedProblem = () =>
  new Response(
    JSON.stringify({
      type: 'https://soirely.com/errors/messages_stopped',
      title: 'Not sent.',
      status: 409,
      stoppedAt: '2030-11-05T08:20:00+00:00',
    }),
    { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
  );

describe('An automatic send in Messages (sc-3974)', () => {
  const DAY = {
    id: '2030-10-29',
    name: 'reminders',
    channels: ['email'],
    sentAt: '2030-10-29T09:00:00+00:00',
    reached: 1,
    sending: false,
  };
  const delivery = (guestId: string, name: string, state: string, reason: string | null) => ({
    guestId,
    name,
    channel: 'email',
    state,
    reason,
    code: state === 'bounced' ? '5.1.1' : null,
    at: '2030-10-29T09:01:00+00:00',
  });

  it('lands in Done among the host’s messages and opens to every guest by name within their group', async () => {
    let answer: (response: Response) => void = () => undefined;
    const sent = onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({
          messages: [{ ...SENT, deliveries: 2 }],
          automatic: [{ ...DAY, deliveries: 4 }],
        }),
      'GET /api/events/ev_1/messages/automatic/reminders/2030-10-29': () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    });

    const row = await screen.findByRole('button', {
      name: /^Automatic · Reminders to answer, Email · Reached 1 of 4, /,
    });
    const done = screen.getByRole('region', { name: 'Done' });
    expect(
      within(done)
        .getAllByRole('button')
        .map((one) => one.getAttribute('aria-label')?.split(',')[0]),
    ).toEqual(['Dinner starts at seven', 'Automatic · Reminders to answer']);

    fireEvent.click(row);
    expect(row.getAttribute('aria-current')).toBe('true');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Automatic · Reminders to answer' }),
    ).toBeTruthy();
    expect(
      screen.getByText('A reminder to each guest of what they still owed that day.'),
    ).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Reached 1 of 4' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Write a follow-up' })).toBeNull();
    expect(
      sent.some(
        ({ line }) => line === 'GET /api/events/ev_1/messages/automatic/reminders/2030-10-29',
      ),
    ).toBe(true);

    answer(
      json({
        send: {
          ...DAY,
          deliveries: [
            delivery('g_joaquin', 'Joaquín Ruiz', 'not_sent', 'no_address'),
            delivery('g_kemi', 'Kemi Bello', 'delivered', null),
            delivery('g_lars', 'Lars Johansson', 'not_sent', 'unsubscribed'),
            delivery('g_tomas', 'Tomás Ferreira', 'bounced', null),
          ],
        },
      }),
    );

    expect(await screen.findByRole('heading', { name: 'Reached 1 of 4' })).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 4 }).map((one) => one.textContent)).toEqual([
      'Bounced · 1',
      'Opted out · 1',
      'Can’t be told · 1',
      'Reached · 1',
    ]);
    expect(
      [...document.querySelectorAll('.mg-legend-item')].map((item) => [
        item.textContent,
        item.querySelector('.mg-mark')?.className,
      ]),
    ).toEqual([
      ['1 Reached', 'mg-mark is-delivered'],
      ['1 Bounced', 'mg-mark is-bounced'],
      ['1 Opted out', 'mg-mark is-optout'],
      ['1 Can’t be told', 'mg-mark is-none'],
    ]);
    expect(lineIn('Bounced · 1', 'Email · Bounced')).toBe(
      'Email · Bounced · This address doesn’t exist (5.1.1)',
    );
    expect(lineIn('Opted out · 1', 'Email · Not sent')).toBe('Email · Not sent · Unsubscribed');
    expect(lineIn('Can’t be told · 1', 'Email')).toBe('Email · No email address');
    expect(
      within(screen.getByRole('region', { name: 'Reached · 1' })).getByText('Kemi Bello'),
    ).toBeTruthy();
  });

  it('names both channels and lists each guest once with a line per channel (sc-112821)', async () => {
    const both = { ...DAY, channels: ['email', 'sms'] };
    const line = (
      guestId: string,
      name: string,
      channel: 'email' | 'sms',
      state: string,
      reason: string | null = null,
      more: Record<string, unknown> = {},
    ) => ({ ...delivery(guestId, name, state, reason), channel, ...more });
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [], automatic: [{ ...both, reached: 3, deliveries: 7 }] }),
      'GET /api/events/ev_1/messages/automatic/reminders/2030-10-29': () =>
        json({
          send: {
            ...both,
            reached: 3,
            deliveries: [
              line('g_ana', 'Ana Pereira', 'sms', 'queued', null, { held: 'credits' }),
              line('g_bruno', 'Bruno Alves', 'email', 'delivered'),
              line('g_bruno', 'Bruno Alves', 'sms', 'not_sent', 'opted_out'),
              line('g_hana', 'Hana Sato', 'email', 'delivered'),
              line('g_hana', 'Hana Sato', 'sms', 'queued', null, { waitsForMorning: true }),
              line('g_ines', 'Inês Duarte', 'sms', 'not_sent', 'opted_out'),
              line('g_ines', 'Inês Duarte', 'email', 'delivered'),
              line('g_mei', 'Mei Lin Chen', 'sms', 'not_sent', 'too_late'),
              line('g_rafael', 'Rafael Costa', 'sms', 'bounced', null, { code: '30003' }),
              line('g_vale', 'Valentina Restrepo', 'sms', 'queued', null, {
                waitsForMorning: true,
              }),
            ],
          },
        }),
    });

    fireEvent.click(
      await screen.findByRole('button', {
        name: /^Automatic · Reminders to answer, Email and SMS · Reached 3 of 7, /,
      }),
    );

    const heading = await screen.findByRole('heading', {
      level: 2,
      name: 'Automatic · Reminders to answer',
    });
    expect(heading.nextElementSibling?.textContent).toMatch(/^Email and SMS · /);
    const bell = within(heading.closest('header')!).getByRole('button', {
      name: /^Notifications/u,
    });
    expect(bell.closest('.mg-head-acts')).not.toBeNull();
    expect(await screen.findByRole('heading', { name: 'Reached 3 of 7' })).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 4 }).map((one) => one.textContent)).toEqual([
      'In progress · 1',
      'Held · 1',
      'Failed · 1',
      'Not sent: too late · 1',
      'Reached · 3',
    ]);
    const reached = within(screen.getByRole('region', { name: 'Reached · 3' }));
    const linesOf = (scope: typeof reached, name: string) =>
      [
        ...(scope.getByText(name).closest('li')?.querySelectorAll('.mg-person-lines > li') ?? []),
      ].map((one) => one.textContent);
    expect(linesOf(reached, 'Bruno Alves')).toEqual([
      expect.stringMatching(/^Email · Delivered · \d\d:\d\d$/),
      'SMS · Not sent · Stopped texts',
    ]);
    expect(linesOf(reached, 'Hana Sato')).toEqual([
      expect.stringMatching(/^Email · Delivered · \d\d:\d\d$/),
      'SMS · Waiting until 09:00, their time',
    ]);
    expect(linesOf(reached, 'Inês Duarte')).toEqual([
      'SMS · Not sent · Stopped texts',
      expect.stringMatching(/^Email · Delivered · \d\d:\d\d$/),
    ]);
    expect(lineIn('In progress · 1', 'SMS')).toBe('SMS · Waiting until 09:00, their time');
    expect(lineIn('Held · 1', 'SMS · Held: waiting for credits')).toBe(
      'SMS · Held: waiting for credits',
    );
    const clockOn = (group: string, bold: string) =>
      within(screen.getByRole('region', { name: group }))
        .getByText(bold)
        .closest('li')
        ?.querySelector('.mg-mark.is-held svg');
    expect(clockOn('In progress · 1', 'SMS')).not.toBeNull();
    expect(clockOn('Held · 1', 'SMS · Held: waiting for credits')).not.toBeNull();
    expect(lineIn('Failed · 1', 'SMS · Failed')).toMatch(/^SMS · Failed · /);
    expect(lineIn('Not sent: too late · 1', 'SMS · Not sent: too late')).toBe(
      'SMS · Not sent: too late',
    );
  });

  it('sets a reminder still sending as its channel in bold and Sending… beside it (sc-3966)', async () => {
    const both = { ...DAY, channels: ['email', 'sms'], reached: 0, sending: true };
    const queued = (channel: 'email' | 'sms', more: Record<string, unknown> = {}) => ({
      ...delivery('g_both', 'Both Bola', 'queued', null),
      channel,
      at: null,
      ...more,
    });
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [], automatic: [{ ...both, deliveries: 2 }] }),
      'GET /api/events/ev_1/messages/automatic/reminders/2030-10-29': () =>
        json({
          send: { ...both, deliveries: [queued('email'), queued('sms', { held: 'credits' })] },
        }),
    });

    fireEvent.click(
      await screen.findByRole('button', { name: /^Automatic · Reminders to answer, / }),
    );

    const lines = [
      ...((await screen.findByText('Both Bola'))
        .closest('li')
        ?.querySelectorAll('.mg-person-lines > li') ?? []),
    ];
    expect(lines.map((one) => one.textContent)).toEqual([
      'Email · Sending…',
      'SMS · Held: waiting for credits',
    ]);
    expect(lines.map((one) => one.querySelector('strong')?.textContent)).toEqual([
      'Email',
      'SMS · Held: waiting for credits',
    ]);
  });

  it('reads Before you come’s held and dropped texts with why, and a guest it could not email as Not reached (sc-4329)', async () => {
    const before = {
      ...DAY,
      id: 'before-you-come',
      name: 'beforeYouCome',
      channels: ['email', 'sms', 'whatsapp'],
    };
    const line = (
      guestId: string,
      name: string,
      channel: 'email' | 'sms' | 'whatsapp',
      state: string,
      reason: string | null = null,
      more: Record<string, unknown> = {},
    ) => ({ ...delivery(guestId, name, state, reason), channel, ...more });
    const open = async (deliveries: unknown[]) => {
      onMessages({
        'GET /api/events/ev_1/messages': () =>
          json({ messages: [], automatic: [{ ...before, deliveries: 3 }] }),
        'GET /api/events/ev_1/messages/automatic/before-you-come': () =>
          json({ send: { ...before, deliveries } }),
      });
      fireEvent.click(
        await screen.findByRole('button', { name: /^Automatic · Before you come, / }),
      );
      await screen.findByRole('heading', { level: 2, name: 'Automatic · Before you come' });
    };
    const linesOf = (name: string) =>
      [
        ...(screen.getByText(name).closest('li')?.querySelectorAll('.mg-person-lines > li') ?? []),
      ].map((one) => one.textContent);

    await open([
      line('g_ada', 'Ada Obi', 'email', 'delivered'),
      line('g_ada', 'Ada Obi', 'sms', 'queued', null, { held: 'credits' }),
      line('g_kofi', 'Kofi Asante', 'email', 'not_sent', 'no_address'),
      line('g_kofi', 'Kofi Asante', 'whatsapp', 'queued', null, { held: 'credits' }),
      line('g_nana', 'Nana Owusu', 'email', 'not_sent', 'no_address'),
    ]);

    expect(linesOf('Ada Obi')[1]).toBe(
      'SMS · HeldNo credits left. It goes once you add credits, if that is before the event starts.',
    );
    expect(linesOf('Kofi Asante')).toEqual([
      'WhatsApp · HeldNo credits left. It goes once you add credits, if that is before the event starts.',
    ]);
    expect(linesOf('Nana Owusu')).toEqual(['Not reached · No email address']);
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: 'Reached 1 of 3 · 1 held · 1 no email or phone',
      }),
    ).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Held · 1' })).toBeTruthy();
    const inset = document.querySelector('.am-sent-held');
    expect(inset?.querySelector('strong')?.textContent).toBe('Held');
    expect(within(inset as HTMLElement).getByRole('link', { name: 'Add credits' })).toBeTruthy();

    cleanup();
    await open([
      line('g_ada', 'Ada Obi', 'email', 'delivered'),
      line('g_ada', 'Ada Obi', 'sms', 'not_sent', 'too_late', { held: 'credits' }),
      line('g_kofi', 'Kofi Asante', 'whatsapp', 'not_sent', 'too_late', { held: 'credits' }),
      line('g_nana', 'Nana Owusu', 'email', 'not_sent', 'no_address'),
    ]);

    expect(
      screen.getByRole('heading', {
        level: 3,
        name: 'Reached 1 of 3 · 1 not sent: too late · 1 no email or phone',
      }),
    ).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Not sent: too late · 1' })).toBeTruthy();
    expect(linesOf('Ada Obi')[1]).toBe(
      'SMS · Not sent: too lateNo credits left when the event started. It was not charged.',
    );
    expect(document.querySelector('.am-sent-held strong')?.textContent).toBe('Not sent: too late');
    expect(document.querySelector('.am-sent-held a')).toBeNull();

    cleanup();
    await open([
      line('g_ada', 'Ada Obi', 'email', 'delivered'),
      line('g_ada', 'Ada Obi', 'sms', 'not_sent', 'too_late'),
    ]);

    expect(linesOf('Ada Obi')[1]).toBe('SMS · Not sent: too late');
    expect(document.querySelector('.am-sent-held')).toBeNull();
  });

  it('uses the same receipt age in Before you come’s legend and guest rows', async () => {
    const before = { ...DAY, id: 'before-you-come', name: 'beforeYouCome', channels: ['email'] };
    const sent = (id: string, name: string, hoursAgo: number, address: string) => ({
      ...delivery(id, name, 'sent', null),
      at: new Date(Date.now() - hoursAgo * 3_600_000).toISOString(),
      address,
    });
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [], automatic: [{ ...before, deliveries: 2 }] }),
      'GET /api/events/ev_1/messages/automatic/before-you-come': () =>
        json({
          send: {
            ...before,
            deliveries: [
              sent('g_ada', 'Ada Obi', 25, 'ada@example.com'),
              sent('g_ben', 'Ben Obi', 1, 'ben@example.com'),
            ],
          },
        }),
    });
    fireEvent.click(await screen.findByRole('button', { name: /^Automatic · Before you come, / }));

    const late = await screen.findByRole('region', { name: 'Not confirmed · 1' });
    const legend = document.querySelector('.mg-legend') as HTMLElement;
    expect(within(legend).getByText(/Not confirmed/u).textContent).toBe('1 Not confirmed');
    expect(within(legend).getByText(/In progress/u).textContent).toBe('1 In progress');
    const line = within(late).getByText('Email · Sent').closest('li');
    expect(line?.textContent).toMatch(
      /^Email · Sent · Delivery not confirmed · \d\d:\d\d · ada@example.com$/u,
    );
    expect(line?.querySelector('.mg-mark.is-unconfirmed')).not.toBeNull();
    const progress = screen.getByRole('region', { name: 'In progress · 1' });
    expect(within(progress).getByText('Email · Sent').closest('li')?.textContent).toMatch(
      /^Email · Sent · \d\d:\d\d · ben@example.com$/u,
    );
  });

  it('heads Before you come’s guests with no email address and a mobile number as their own group, before No email or phone (sc-159881)', async () => {
    const before = { ...DAY, id: 'before-you-come', name: 'beforeYouCome', channels: ['email'] };
    const noAddress = (guestId: string, name: string) => ({
      ...delivery(guestId, name, 'not_sent', 'no_address'),
      channel: 'email',
    });
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [], automatic: [{ ...before, deliveries: 4 }] }),
      'GET /api/events/ev_1/messages/automatic/before-you-come': () =>
        json({
          send: {
            ...before,
            reached: 1,
            noEmail: 2,
            noEmailGuests: ['g_dayo', 'g_efe'],
            deliveries: [
              { ...delivery('g_ada', 'Ada Obi', 'delivered', null), channel: 'email' },
              noAddress('g_dayo', 'Dayo Ade'),
              noAddress('g_efe', 'Efe Ola'),
              noAddress('g_mei', 'Mei Lin Chen'),
            ],
          },
        }),
    });
    fireEvent.click(await screen.findByRole('button', { name: /^Automatic · Before you come, / }));

    expect(
      await screen.findByRole('heading', {
        level: 3,
        name: 'Reached 1 of 4 · 2 with no email address · 1 no email or phone',
      }),
    ).toBeTruthy();
    const groups = [...document.querySelectorAll('.mg-group-of')].map((one) =>
      one.getAttribute('aria-label'),
    );
    expect(groups).toEqual(['No email address · 2', 'No email or phone · 1', 'Reached · 1']);
    expect(
      within(screen.getByRole('region', { name: 'No email address · 2' }))
        .getAllByRole('listitem')
        .map((one) => one.querySelector('.mg-person-name')?.textContent)
        .filter(Boolean),
    ).toEqual(['Dayo Ade', 'Efe Ola']);
  });

  it.each(['stopped', 'sent', 'event started', 'switched off', 'switched off during check'])(
    'Before you come handles recovery when %s',
    async (state) => {
      const started = state === 'event started';
      let switchedOff = state === 'switched off';
      const before = { ...DAY, id: 'before-you-come', name: 'beforeYouCome', channels: ['email'] };
      const missing = ['Ada', 'Ben', 'Chi'].map((name) =>
        delivery(name, name, 'not_sent', 'no_address'),
      );
      const arrived = Array.from({ length: 9 }, (_, i) =>
        delivery(String(i), String(i), 'delivered', null),
      );
      const path = '/api/events/ev_1/messages/before-you-come';
      let updated = false;
      const adaGuest = {
        id: 'Ada',
        fullName: 'Ada',
        mobile: '+447700900001',
        email: null,
        reply: 'coming',
        invitation: null,
        added: { at: '2026-10-01T10:00:00Z', by: null },
        companions: [],
      };
      const calls = onMessages(
        {
          'GET /api/events/ev_1/guests/Ada': () => json({ guest: adaGuest }),
          'PUT /api/events/ev_1/guests/Ada': () => {
            updated = true;
            return json({ guest: { ...adaGuest, email: 'ada@example.org' } });
          },
          'GET /api/events/ev_1/messages': () =>
            json({ messages: [], automatic: [{ ...before, deliveries: 12, reached: 9 }] }),
          'GET /api/events/ev_1/messages/automatic/before-you-come': () =>
            json({
              send: {
                ...before,
                deliveries: [...arrived, ...missing],
                noEmailGuests: missing.map((one) => one.guestId),
                noEmail: 3,
                reached: 9,
                recoveryGuests: switchedOff ? [] : ['Ada', 'Ben', 'Chi'],
                textable: switchedOff ? [] : ['Ada', 'Ben', 'Chi'],
                updated: updated ? { Ada: ['emailAdded'] } : {},
              },
            }),
          [`POST ${path}/resend`]: () => {
            if (state === 'stopped') return stoppedProblem();
            if (state === 'switched off during check') {
              switchedOff = true;
              return json({ title: 'Conflict', status: 409, type: 'conflict' }, 409);
            }
            return json({ id: before.id, queued: { sms: 3 }, notSent: {} }, 202);
          },
          [`POST ${path}/resend/check`]: (body) => {
            const sms = (body as { channels: string[] }).channels.includes('sms');
            return json({
              people: sms ? 3 : 0,
              of: 3,
              toldByEmail: 0,
              toldByTexts: sms ? 3 : 0,
              toldByWhatsApp: 0,
              textsWaiting: 0,
              textsHeld: 0,
              whatsAppHeld: 0,
              peopleWaiting: 0,
              insteadOfTexts: 0,
              notConfirmed: 0,
              leftOutInProgress: 0,
              leftOutHeld: 0,
              cantBeTold: (sms ? [] : missing).map((one) => ({
                ...one,
                reasons: [{ channel: 'email', reason: 'no_address' }],
                smsOff: false,
              })),
              credits: null,
              rates: null,
            });
          },
        },
        started ? { startsAt: '2020-01-01T12:00:00Z' } : {},
      );
      fireEvent.click(
        await screen.findByRole('button', { name: /^Automatic · Before you come, / }),
      );
      await screen.findByRole('heading', { name: 'Everyone · 12' });
      fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
      expect(
        screen
          .getAllByRole('menuitemradio')
          .map((item) =>
            [
              item.querySelector('.today-grow')?.textContent,
              item.lastElementChild?.textContent,
            ].join(' · '),
          ),
      ).toEqual([
        'Everyone · 12',
        'Not reached · 3',
        'No email address · 3',
        'Reached · 9',
        'Marked as told · 0',
      ]);
      fireEvent.click(screen.getByRole('menuitemradio', { name: /^No email address/ }));
      expect(screen.queryByRole('region', { name: 'Reached · 9' })).toBeNull();
      const ada = within(screen.getByText('Ada').closest('.mg-person') as HTMLElement);
      expect(ada.getByRole('button', { name: 'Add an email address' })).toBeTruthy();
      expect(ada.getByRole('button', { name: 'Mark as told in person' })).toBeTruthy();
      expect(ada.queryByRole('button', { name: 'Add a phone number' })).toBeNull();
      expect(Boolean(ada.queryByRole('button', { name: 'Try SMS instead' }))).toBe(
        !started && !switchedOff,
      );
      const chi = within(screen.getByText('Chi').closest('.mg-person') as HTMLElement);
      expect(Boolean(chi.queryByRole('button', { name: 'Try SMS instead' }))).toBe(
        !started && !switchedOff,
      );
      if (started || switchedOff) {
        expect(screen.queryByRole('button', { name: /^Resend/ })).toBeNull();
        fireEvent.click(ada.getByRole('button', { name: 'Add an email address' }));
        fireEvent.change(await ada.findByRole('textbox', { name: 'Email address' }), {
          target: { value: 'ada@example.org' },
        });
        fireEvent.click(ada.getByRole('button', { name: 'Save' }));
        await waitFor(() => expect(screen.getByText(/Updated · not sent yet/)).toBeTruthy());
        expect(ada.queryByRole('button', { name: 'Send to Ada again' })).toBeNull();
        expect(ada.queryByRole('button', { name: 'Not now' })).toBeNull();
        return;
      }
      fireEvent.click(screen.getByRole('button', { name: 'Resend to the 3 not reached' }));
      await screen.findByText('None of the 3 can be told yet');
      expect(calls.find((call) => call.line === `POST ${path}/resend/check`)?.body).toMatchObject({
        channels: ['email'],
      });
      for (const { name } of missing)
        expect(screen.getByText(`${name} · No email address`)).toBeTruthy();
      const check = screen.getByRole('alertdialog');
      fireEvent.click(within(check).getByRole('button', { name: 'Back to Who it reached' }));
      const resend = screen.getByRole('button', { name: 'Resend to the 3 not reached' });
      await waitFor(() => expect(document.activeElement).toBe(resend));

      fireEvent.click(resend);
      fireEvent.click(await screen.findByRole('checkbox', { name: 'SMS' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Send to 3 people' }));
      if (state === 'switched off during check') {
        await waitFor(() => {
          expect(screen.queryByRole('button', { name: /^Resend/ })).toBeNull();
          expect(screen.queryByRole('button', { name: 'Try SMS instead' })).toBeNull();
        });
        expect(screen.queryByRole('alertdialog')).toBeNull();
        expect(screen.getAllByRole('button', { name: 'Mark as told in person' })).toHaveLength(3);
        return;
      }
      if (state === 'sent') {
        await waitFor(() => {
          const heading = screen.getByRole('heading', { name: 'Automatic · Before you come' });
          expect(document.activeElement).toBe(heading);
        });
        expect(screen.queryByRole('alertdialog')).toBeNull();
        return;
      }

      const refusal = (await screen.findByText(STOP_LEAD)).closest('p') as HTMLElement;
      await waitFor(() => expect(document.activeElement).toBe(refusal));
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(
        refusal.compareDocumentPosition(
          screen.getByRole('button', { name: 'Resend to the 3 not reached' }),
        ) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    },
  );

  it('keeps the first-time empty state only while there is neither a message nor a send', async () => {
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [], automatic: [{ ...DAY, deliveries: 3, reached: 0 }] }),
    });

    expect(
      await screen.findByRole('button', {
        name: /^Automatic · Reminders to answer, Email · Reached 0 of 3, /,
      }),
    ).toBeTruthy();
    expect(screen.queryByText('No conversations yet')).toBeNull();
  });
});

describe('A sent message’s head (sc-117928)', () => {
  async function headOf(standing: Record<string, unknown>): Promise<string> {
    const message = { ...SENT, ...standing };
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...message, message: undefined, deliveries: 4, follows: null }] }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...message, follows: null } }),
    });

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    const heading = await screen.findByRole('heading', {
      level: 2,
      name: 'Dinner starts at seven',
    });

    return heading.nextElementSibling?.textContent ?? '';
  }

  it.each([
    ['one channel', ['email'], 'To all guests · 4 · on their page · told by Email'],
    ['two', ['email', 'sms'], 'To all guests · 4 · on their page · told by Email and SMS'],
    [
      'all three',
      ['email', 'sms', 'whatsapp'],
      'To all guests · 4 · on their page · told by Email, SMS and WhatsApp',
    ],
    ['none', [], 'To all guests · 4 · on their page'],
    [
      'Send without WhatsApp with SMS also ticked',
      ['email', 'sms'],
      'To all guests · 4 · on their page · told by Email and SMS',
    ],
    ['Send by email only', ['email'], 'To all guests · 4 · on their page · told by Email'],
  ])('says who, how many and how a sent message told them, %s', async (_name, channels, head) => {
    expect(await headOf({ channels })).toBe(head);
  });

  it('counts one guest as 1, and many in the reader’s language', async () => {
    expect(await headOf({ people: 1 })).toBe('To all guests · 1 · on their page · told by Email');
    cleanup();
    expect(await headOf({ people: 1200 })).toBe(
      'To all guests · 1,200 · on their page · told by Email',
    );
  });

  it('counts the guests a Later message went to, not those its check showed', async () => {
    expect(await headOf({ goes: 'later', goesAt: '2030-11-15T19:00:00+00:00', people: 3 })).toBe(
      'To all guests · 3 · on their page · told by Email',
    );
  });

  it('counts the check in the ten seconds', async () => {
    expect(
      await headOf({
        state: 'countdown',
        goes: 'countdown',
        sendsAt: '2099-11-10T19:42:10+01:00',
        people: 96,
        reached: 0,
        deliveries: [],
      }),
    ).toBe('To all guests · 96 · on their page · told by Email');
  });

  it('names email mid-sentence in lower case where the language writes it so', async () => {
    await act(() => i18next.changeLanguage('fr'));

    try {
      expect(await headOf({ channels: ['email', 'sms'] })).toMatch(
        /· sur leur page · prévenus par e-mail et SMS$/u,
      );
    } finally {
      await act(() => i18next.changeLanguage('en'));
    }
  });

  it('carries no count on a Scheduled message even when the API counts who matches now', async () => {
    expect(await headOf({ ...SCHEDULED, people: 13 })).toBe('To all guests · Scheduled');
  });

  it.each([
    [
      'Cancelled',
      { state: 'cancelled', cancelledBy: 'Folake Adeyemi' },
      'To all guests · Cancelled',
    ],
    ['too late', { state: 'too_late' }, 'To all guests · Not sent: too late'],
    ['matched nobody', { state: 'nobody_matched' }, 'To all guests'],
  ])('carries no count on a message that never went: %s', async (_name, standing, head) => {
    expect(
      await headOf({
        ...SCHEDULED,
        channels: ['email', 'sms'],
        endedAt: '2030-11-15T19:00:00+00:00',
        ...standing,
      }),
    ).toBe(head);
  });
});

describe('Messages keeps the bell at the top right of the right pane (sc-125908)', () => {
  async function theBell(): Promise<HTMLElement> {
    await screen.findByRole('heading', { level: 1, name: 'Messages' });
    const bells = await screen.findAllByRole('button', { name: /^Notifications/u });

    expect(bells).toHaveLength(1);
    expect(bells[0]!.closest('.mg-pane')).not.toBeNull();

    return bells[0]!;
  }

  it('puts it in a top row of its own with no conversation open', async () => {
    onMessages();

    expect((await theBell()).closest('.mg-in.is-idle > .mg-bell-row')).not.toBeNull();
  });

  it('puts it in a top row of its own while a conversation loads', async () => {
    onMessages(
      { 'GET /api/events/ev_1/messages/m_1': () => new Promise<Response>(() => {}) },
      {},
      {
        opensMessage: 'm_1',
      },
    );

    expect((await theBell()).closest('.mg-pane.is-loading > .mg-bell-row')).not.toBeNull();
  });

  it('ends the composer’s To row with it, after the To chip', async () => {
    onMessages();
    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    const bell = await theBell();
    const row = bell.closest('.mg-to-row');

    expect(row).not.toBeNull();
    expect(row!.lastElementChild?.contains(bell)).toBe(true);
  });

  it('ends the invitation composer’s To row with it', async () => {
    onMessages({}, {}, { invite: 'notInvited' });

    expect((await theBell()).closest('.mg-to-row')).not.toBeNull();
  });

  it('gives the preview a top row with only the bell', async () => {
    onMessages({
      'GET /api/events/ev_1/messages/preview/g_ada': () =>
        json({
          guest: {
            id: 'g_ada',
            name: 'Ada Obi',
            greetAs: null,
            language: 'en',
            languageFrom: 'host',
          },
          notices: [],
        }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    writeMessage(await screen.findByRole('textbox', { name: 'Message' }), 'Dinner at seven');
    await previewOn();

    expect((await theBell()).closest('.mg-in.is-compose > .mg-bell-row')).not.toBeNull();
  });
});

describe('An open conversation and Who it reached end their top row with the bell (sc-125895)', () => {
  async function theBell(): Promise<HTMLElement> {
    const bells = await screen.findAllByRole('button', { name: /^Notifications/u });

    expect(bells).toHaveLength(1);

    return bells[0]!;
  }

  function lastIn(selector: string, bell: HTMLElement) {
    const row = bell.closest(selector);

    expect(row).not.toBeNull();
    expect(row!.lastElementChild?.contains(bell)).toBe(true);
  }

  function onSent(event: Record<string, unknown> = {}) {
    const { message: _body, deliveries, ...summary } = { ...SENT, follows: null };
    onMessages(
      {
        'GET /api/events/ev_1/messages': () =>
          json({ messages: [{ ...summary, deliveries: deliveries.length }] }),
        'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...SENT, follows: null } }),
      },
      event,
    );
  }

  it('ends a sent message’s header with it', async () => {
    onSent();
    fireEvent.click(await screen.findByRole('button', { name: /^Dinner starts at seven/ }));
    await screen.findByRole('log', { name: /Dinner starts at seven/ });

    lastIn('.mg-head', await theBell());
  });

  it('ends a Scheduled message’s header with it', async () => {
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...SCHEDULED, message: undefined, deliveries: 0, follows: null }] }),
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: { ...SCHEDULED, deliveries: [], follows: null } }),
    });
    const section = await screen.findByRole('region', { name: 'Scheduled' });
    fireEvent.click(within(section).getByRole('button', { name: /Dinner starts at seven/ }));
    await screen.findByRole('button', { name: 'Cancel…' });

    lastIn('.mg-head', await theBell());
  });

  it('ends Who it reached’s top row with it, Back first', async () => {
    onSent();
    fireEvent.click(await screen.findByRole('button', { name: /^Dinner starts at seven/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Who it reached/ }));
    await screen.findByRole('heading', { level: 2, name: /^Reached/ });
    const bell = await theBell();

    lastIn('.mg-reached-top', bell);
    expect(bell.closest('.mg-reached-top')!.firstElementChild?.className).toBe('desk-back');
  });

  it('ends an automatic send’s header with it while its deliveries load', async () => {
    onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({
          messages: [],
          automatic: [
            {
              id: '2030-10-29',
              name: 'reminders',
              channels: ['email'],
              sentAt: '2030-10-29T09:00:00+00:00',
              reached: 1,
              sending: false,
              deliveries: 1,
            },
          ],
        }),
      'GET /api/events/ev_1/messages/automatic/reminders/2030-10-29': () =>
        new Promise<Response>(() => {}),
    });
    fireEvent.click(
      await screen.findByRole('button', { name: /^Automatic · Reminders to answer/ }),
    );
    await screen.findByRole('heading', { level: 2, name: 'Automatic · Reminders to answer' });

    lastIn('.mg-head', await theBell());
  });

  it('shows it the same to a member who may read Messages but not send', async () => {
    onSent({ permissions: OWNER_PERMISSIONS.filter((one) => one !== 'messages.manage') });
    fireEvent.click(await screen.findByRole('button', { name: /^Dinner starts at seven/ }));
    await screen.findByRole('log', { name: /Dinner starts at seven/ });

    lastIn('.mg-head', await theBell());
  });
});

describe('Messages while its list loads (sc-130896)', () => {
  const HELD = { 'GET /api/events/ev_1/messages': () => new Promise<Response>(() => {}) };

  function listRows(): Element[] {
    return [...document.querySelectorAll('.mg-list .mg-loading .mg-bones')];
  }

  function paneBubbles(): string[] {
    return [...document.querySelectorAll('.mg-pane.is-loading > .mg-bone-bubble')].map((one) =>
      one.classList.contains('is-right') ? 'right' : 'left',
    );
  }

  it('holds six rows under Automatic messages and the bell over four bubbles, with no idle line or composer', async () => {
    onMessages(HELD);

    const words = await screen.findByText('Loading messages…');
    expect(words.closest('.mg-loading')?.getAttribute('role')).toBe('status');
    expect(listRows()).toHaveLength(6);
    expect(document.querySelector('.mg-loading ul')?.getAttribute('aria-hidden')).toBe('true');
    expect(paneBubbles()).toEqual(['right', 'left', 'right', 'left']);
    expect(document.querySelector('.mg-pane.is-loading > .mg-bell-row')).not.toBeNull();
    expect(screen.queryByText('Pick a conversation, or write to your guests below.')).toBeNull();
    expect(screen.queryByText('Pick a conversation.')).toBeNull();
    expect(screen.queryByPlaceholderText('Write to your guests')).toBeNull();
    expect(document.querySelector('.mg-in.is-idle')).toBeNull();
  });

  it('holds the same bubbles for a closed event', async () => {
    onMessages(HELD, { phase: 'draft', status: 'draft' });

    await waitFor(() => expect(paneBubbles()).toHaveLength(4));
    expect(screen.queryByText('Pick a conversation.')).toBeNull();
  });

  it('holds the same bubbles for a member who may only read Messages', async () => {
    signedInTo = membership({ id: 'org_1', name: 'Ìrè Events', permissions: ['messages.read'] });
    onMessages(HELD, { permissions: ['messages.read'] });

    await waitFor(() => expect(paneBubbles()).toHaveLength(4));
    expect(listRows()).toHaveLength(6);
  });

  it('draws the composer it was opened to, and the six rows beside it', async () => {
    onMessages(HELD, {}, { write: 'chosen', ids: ['g_1'] });

    await waitFor(() => expect(listRows()).toHaveLength(6));
    expect(paneBubbles()).toEqual([]);
    expect(document.querySelector('.mg-in.is-compose')).not.toBeNull();
  });

  it('draws the six rows and four bubbles again while Try again reloads a failed list', async () => {
    let asked = 0;
    onMessages({
      'GET /api/events/ev_1/messages': () => {
        asked += 1;
        return asked === 1 ? new Response('{}', { status: 500 }) : new Promise<Response>(() => {});
      },
    });

    const failed = await screen.findByText('The messages did not load.');
    expect(paneBubbles()).toEqual([]);
    expect(screen.getByText('Pick a conversation, or write to your guests below.')).toBeTruthy();

    fireEvent.click(
      within(failed.parentElement as HTMLElement).getByRole('button', { name: 'Try again' }),
    );

    await waitFor(() => expect(listRows()).toHaveLength(6));
    expect(paneBubbles()).toHaveLength(4);
  });

  it('draws no rows or bubbles once the list is in', async () => {
    onMessages();

    await screen.findByText('No conversations yet');
    expect(document.querySelector('.mg-in.is-idle')).not.toBeNull();
    expect(listRows()).toEqual([]);
    expect(paneBubbles()).toEqual([]);
  });
});

describe('Messages waits for both of its list’s requests (sc-214964)', () => {
  const MESSAGES = 'GET /api/events/ev_1/messages';
  const CONVERSATIONS = 'GET /api/events/ev_1/conversations';
  const BOTH = [
    { slow: CONVERSATIONS, other: MESSAGES },
    { slow: MESSAGES, other: CONVERSATIONS },
  ];
  const FAILURES: { how: string; fail: Answer }[] = [
    { how: 'HTTP 500', fail: () => problem('server_error', 500) },
    {
      how: 'a dropped connection',
      fail: () => Promise.reject(new TypeError('Failed to fetch')),
    },
  ];
  const FULL: Record<string, Answer> = {
    [MESSAGES]: () =>
      json({ messages: [{ ...SENT, state: 'sent', deliveries: SENT.deliveries.length }] }),
    [CONVERSATIONS]: () =>
      json({
        waiting: 1,
        notMatched: 0,
        conversations: [
          {
            key: 'guest:g_1',
            kind: 'guest',
            guestId: 'g_1',
            name: 'Marta Silva',
            channel: 'email',
            firstLine: 'Can I bring a guest?',
            at: SENT.sentAt,
            section: 'needsYou',
            tag: null,
            done: null,
          },
        ],
      }),
  };
  const READ_ONLY = OWNER_PERMISSIONS.filter((one) => one !== 'messages.manage');

  function held(answer: Answer): { answer: Answer; arrive: () => Promise<void> } {
    let open = (): void => {};
    const waiting = new Promise<void>((done) => {
      open = done;
    });

    return {
      answer: async (body) => {
        await waiting;
        return answer(body);
      },
      arrive: () => act(async () => open()),
    };
  }

  const guestRow = () => screen.queryByRole('button', { name: /Marta Silva/ });
  const sentRow = () => screen.queryByRole('button', { name: /^Dinner starts at seven/ });

  function drawsLoading(): void {
    expect(screen.getAllByText('Loading messages…')).toHaveLength(1);
    expect(document.querySelectorAll('.mg-list .mg-loading .mg-bones')).toHaveLength(6);
    expect(document.querySelectorAll('.mg-pane.is-loading > .mg-bone-bubble')).toHaveLength(4);
    expect(document.querySelector('.mg-in')).toBeNull();
    expect(screen.queryByText('No conversations yet')).toBeNull();
    expect(screen.queryByText('The messages did not load.')).toBeNull();
    expect(guestRow()).toBeNull();
    expect(sentRow()).toBeNull();
  }

  function drawsFailed(): void {
    expect(screen.getByRole('alert').textContent).toContain('The messages did not load.');
    expect(screen.queryByText('No conversations yet')).toBeNull();
    expect(screen.queryByText('Loading messages…')).toBeNull();
    expect(guestRow()).toBeNull();
    expect(sentRow()).toBeNull();
  }

  async function answered(sent: { line: string }[], line: string): Promise<void> {
    await waitFor(() => expect(sent.some((one) => one.line === line)).toBe(true));
    await act(() => new Promise((done) => setTimeout(done, 20)));
  }

  it.each(
    BOTH.flatMap((one) => [
      { ...one, who: 'an owner', permissions: OWNER_PERMISSIONS },
      { ...one, who: 'a member who may only read', permissions: READ_ONLY },
    ]),
  )(
    'draws no part of the list for $who until $slow answers',
    async ({ slow, other, permissions }) => {
      const late = held(FULL[slow]!);
      signedInTo = membership({ id: 'org_1', name: 'Ìrè Events', permissions });
      const sent = onMessages({ ...FULL, [slow]: late.answer }, { permissions });

      await answered(sent, other);
      drawsLoading();

      await late.arrive();
      const needsYou = await screen.findByRole('region', { name: /^Needs you/ });
      expect(within(needsYou).getByRole('button', { name: /Marta Silva/ })).toBeTruthy();
      expect(sentRow()).toBeTruthy();
      expect(screen.queryByText('Loading messages…')).toBeNull();
    },
  );

  it('never reads No conversations yet before a waiting guest arrives', async () => {
    const late = held(FULL[CONVERSATIONS]!);
    const sent = onMessages({ [CONVERSATIONS]: late.answer });

    await answered(sent, MESSAGES);
    drawsLoading();

    await late.arrive();
    await waitFor(() => expect(guestRow()).toBeTruthy());
    expect(screen.queryByText('No conversations yet')).toBeNull();
  });

  it.each(BOTH.flatMap(({ slow }) => FAILURES.map((failure) => ({ ...failure, line: slow }))))(
    'fails the whole list when $line ends in $how, and Try again asks for both',
    async ({ line, fail }) => {
      const answers = { ...FULL, [line]: fail };
      const sent = onMessages(answers);
      const reads = (one: string) => sent.filter((request) => request.line === one).length;
      const tryAgain = () => fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

      await screen.findByText('The messages did not load.');
      await answered(sent, MESSAGES);
      await answered(sent, CONVERSATIONS);
      drawsFailed();

      const before = { messages: reads(MESSAGES), conversations: reads(CONVERSATIONS) };
      const failing = held(fail);
      answers[line] = failing.answer;
      tryAgain();
      await waitFor(() => {
        expect(reads(MESSAGES)).toBe(before.messages + 1);
        expect(reads(CONVERSATIONS)).toBe(before.conversations + 1);
      });
      await act(() => new Promise((done) => setTimeout(done, 20)));
      drawsLoading();

      await failing.arrive();
      await screen.findByText('The messages did not load.');
      drawsFailed();

      const late = held(FULL[line]!);
      answers[line] = late.answer;
      tryAgain();
      await waitFor(() => expect(reads(line)).toBe(before.messages + 2));
      await act(() => new Promise((done) => setTimeout(done, 20)));
      drawsLoading();

      await late.arrive();
      await waitFor(() => expect(guestRow()).toBeTruthy());
      expect(sentRow()).toBeTruthy();
    },
  );

  it.each(BOTH)(
    'keeps every drawn row when a refresh of $slow is slow, then fails',
    async ({ slow }) => {
      const answers = { ...FULL };
      const sent = onMessages(answers);
      const reads = () => sent.filter(({ line }) => line === slow).length;
      await waitFor(() => expect(guestRow()).toBeTruthy());
      const drawn = [guestRow(), sentRow()];
      const before = reads();

      const failing = held(() => problem('server_error', 500));
      answers[slow] = failing.answer;
      act(() => hubMessage(realtimeTopic('EventReplies', 'ev_1'))?.({ type: 'reply' }));
      await waitFor(() => expect(reads()).toBeGreaterThan(before));
      expect([guestRow(), sentRow()]).toEqual(drawn);
      expect(screen.queryByText('Loading messages…')).toBeNull();

      await failing.arrive();
      await act(() => new Promise((done) => setTimeout(done, 20)));
      expect([guestRow(), sentRow()]).toEqual(drawn);
      expect(screen.queryByText('The messages did not load.')).toBeNull();
    },
  );
});

describe('Messages while the event loads (sc-130910)', () => {
  const EVENT_AT = 'GET /api/events/ev_1';

  function held(event: Record<string, unknown> = {}): {
    answers: Record<string, Answer>;
    arrive: () => void;
  } {
    let arrive = (): void => {};
    const waiting = new Promise<Response>((done) => {
      arrive = () => done(json({ event: { ...EVENT, ...event } }));
    });

    return { answers: { [EVENT_AT]: () => waiting }, arrive };
  }

  function theBell(): HTMLElement {
    const bells = screen.getAllByRole('button', { name: /^Notifications/u });

    expect(bells).toHaveLength(1);

    return bells[0]!;
  }

  it('draws both panes with the bell atop the right one, and no crumb', async () => {
    onMessages(held().answers);

    const words = await screen.findByText('Loading the event…');
    expect(words.closest('.mg-list .mg-loading')?.getAttribute('role')).toBe('status');
    expect(screen.getAllByRole('status').filter((one) => one.textContent !== '')).toHaveLength(1);
    expect(document.querySelectorAll('.mg-list .mg-bones')).toHaveLength(7);
    expect(
      document.querySelector('.mg-list [data-bone="automatic"]')?.closest('[aria-hidden]'),
    ).not.toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Messages' })).toBeTruthy();
    expect(document.querySelectorAll('.mg-pane.is-loading > .mg-bone-bubble')).toHaveLength(4);
    expect(theBell().closest('.mg-pane.is-loading > .mg-bell-row')).not.toBeNull();
    expect(document.querySelector('.ev-crumb')).toBeNull();
    expect(screen.queryByRole('button', { name: 'New' })).toBeNull();
  });

  it('keeps the bell where it stood once the event and Messages arrive', async () => {
    const { answers, arrive } = held();
    onMessages(answers);

    await screen.findByText('Loading the event…');
    const row = theBell().closest('.mg-bell-row');
    expect(row?.closest('.ev-msgs > .mg > .mg-pane')).not.toBeNull();

    await act(async () => arrive());

    await screen.findByText('No conversations yet');
    expect(theBell().closest('.ev-msgs > .mg > .mg-pane .mg-bell-row')).not.toBeNull();
    expect(screen.queryByText('Loading the event…')).toBeNull();
  });

  it("draws Automatic messages' heading beside the bell at its own address", async () => {
    onMessages(held().answers, {}, null, '/app/events/ev_1/messages/automatic');

    await screen.findByText('Loading the event…');
    const heading = screen.getByRole('heading', { level: 2, name: 'Automatic messages' });
    expect(heading.closest('.mg-bell-row')?.contains(theBell())).toBe(true);
    expect(document.querySelectorAll('.mg-pane .am-bones')).toHaveLength(2);
    expect(document.querySelectorAll('.mg-pane.is-loading')).toHaveLength(0);
    expect(screen.getAllByRole('status').filter((one) => one.textContent !== '')).toHaveLength(1);
  });

  it("shows today's failure, then the panes again while Try again reloads", async () => {
    let asked = 0;
    onMessages({
      [EVENT_AT]: () => {
        asked += 1;
        return asked === 1 ? new Response('{}', { status: 500 }) : new Promise<Response>(() => {});
      },
    });

    await screen.findByText('The event did not load. Try again in a moment.');
    expect(document.querySelector('.ev-msgs')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await screen.findByText('Loading the event…');
    expect(document.querySelector('.ev-msgs .mg-pane.is-loading')).not.toBeNull();
  });

  it('shows the loading panes to a member without messages.read, then refuses them', async () => {
    const { answers, arrive } = held({
      permissions: OWNER_PERMISSIONS.filter((one) => !one.startsWith('messages.')),
    });
    onMessages(answers);

    await screen.findByText('Loading the event…');
    expect(document.querySelector('.ev-msgs .mg-pane.is-loading')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'New' })).toBeNull();

    await act(async () => arrive());

    expect(
      await screen.findByRole('heading', { name: 'You do not have access to this' }),
    ).toBeTruthy();
    expect(document.querySelector('.ev-msgs .mg')).toBeNull();
    expect(screen.queryByText('Loading the event…')).toBeNull();
  });

  it('shows This event is not available for an event it cannot have', async () => {
    onMessages({ [EVENT_AT]: () => new Response('{}', { status: 404 }) });

    expect(await screen.findByText('This event is not available')).toBeTruthy();
    expect(document.querySelector('.ev-msgs')).toBeNull();
  });

  it("draws today's crumb with the bell while another area's event loads", async () => {
    onMessages(held().answers, {}, null, '/app/events/ev_1/guests');

    await screen.findByText('Loading the event…');
    expect(theBell().closest('.ev-crumb-row')?.querySelector('.ev-crumb')).not.toBeNull();
    expect(document.querySelector('.ev-msgs')).toBeNull();
  });

  it('draws the list with its bell in one pane, and keeps it there once Messages arrives', async () => {
    atOnePane();
    const { answers, arrive } = held();
    onMessages(answers);

    await screen.findByText('Loading the event…');
    expect(document.querySelector('.mg.is-one:not(.is-open)')).not.toBeNull();
    expect(theBell().closest('.mg-list-top')).not.toBeNull();

    await act(async () => arrive());

    await screen.findByText('No conversations yet');
    expect(theBell().closest('.mg-list-top')).not.toBeNull();
  });

  it('moves the bell into the list when narrowed while the event loads, and keeps it there', async () => {
    const width = atOnePane(false);
    const { answers, arrive } = held();
    onMessages(answers);

    await screen.findByText('Loading the event…');
    expect(theBell().closest('.mg-pane.is-loading > .mg-bell-row')).not.toBeNull();

    width.narrow();

    expect(document.querySelector('.mg.is-one:not(.is-open)')).not.toBeNull();
    expect(theBell().closest('.mg-list-top')).not.toBeNull();

    await act(async () => arrive());

    await screen.findByText('No conversations yet');
    expect(theBell().closest('.mg-list-top')).not.toBeNull();
  });

  it('draws ‹ Messages and the bell over the card in one pane at its own address', async () => {
    atOnePane();
    onMessages(held().answers, {}, null, '/app/events/ev_1/messages/automatic');

    await screen.findByText('Loading the event…');
    expect(onePaneOpen()).toBe(true);
    expect(theBell().closest('.mg-one-top')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Messages' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/app/events/ev_1/messages'));
  });
});

/** The window answers as one 641 to 1023 px wide does, or as a desk's when `one` is false, until resized across 1024; restored with the suite's mocks. */
function atOnePane(one = true): { widen: () => void; narrow: () => void } {
  const changed = new Set<() => void>();
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: query === ONE_PANE && one,
        media: query,
        addEventListener: (_: string, listener: () => void) => changed.add(listener),
        removeEventListener: (_: string, listener: () => void) => changed.delete(listener),
      }) as never,
  );

  const resize = (to: boolean) => {
    one = to;
    act(() => changed.forEach((listener) => listener()));
  };

  return { widen: () => resize(false), narrow: () => resize(true) };
}

function onePaneOpen(): boolean {
  return document.querySelector('.mg.is-one')?.classList.contains('is-open') ?? false;
}

describe('One Messages pane from 641 to 1023 px (sc-131250)', () => {
  function withSent(arriving: unknown = null): void {
    const { message: _body, deliveries, ...summary } = { ...SENT, follows: null };
    onMessages(
      {
        'GET /api/events/ev_1/messages': () =>
          json({ messages: [{ ...summary, deliveries: deliveries.length }] }),
        'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...SENT, follows: null } }),
      },
      {},
      arriving,
    );
  }

  it('is the list with nothing open, and no ‹ Messages', async () => {
    atOnePane();
    withSent();

    await screen.findByRole('button', { name: /^Dinner starts at seven/ });

    expect(onePaneOpen()).toBe(false);
    expect(screen.queryByRole('button', { name: 'Messages' })).toBeNull();
    expect(document.querySelectorAll('.notifications')).toHaveLength(1);
    expect(document.querySelector('.mg-list-top .notifications')).not.toBeNull();
  });

  it('opens a message in the list’s place, and ‹ Messages puts focus back on its row', async () => {
    atOnePane();
    withSent();

    const row = await screen.findByRole('button', { name: /^Dinner starts at seven/ });
    fireEvent.click(row);

    expect(await screen.findByRole('log', { name: /Dinner starts at seven/ })).toBeTruthy();
    expect(onePaneOpen()).toBe(true);
    expect(document.querySelectorAll('.notifications')).toHaveLength(1);
    expect(document.querySelector('.mg-one-top .notifications')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Messages' }));

    await waitFor(() => expect(document.activeElement).toBe(row));
    expect(onePaneOpen()).toBe(false);
  });

  it('opens New message in the pane, and ‹ Messages puts focus back on New', async () => {
    atOnePane();
    onMessages();

    const startNew = await screen.findByRole('button', { name: 'New' });
    fireEvent.click(startNew);

    expect(await screen.findByRole('textbox', { name: 'Subject' })).toBeTruthy();
    expect(onePaneOpen()).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Messages' }));

    await waitFor(() => expect(document.activeElement).toBe(startNew));
    expect(screen.queryByRole('textbox', { name: 'Subject' })).toBeNull();
  });

  it('opens what Guests asked for straight in the pane, and ‹ Messages puts focus on the title', async () => {
    atOnePane();
    onMessages({}, {}, { write: 'notReplied' });

    expect(await screen.findByRole('button', { name: /^Hasn’t replied · 1/ })).toBeTruthy();
    expect(onePaneOpen()).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Messages' }));

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Messages' })),
    );
  });

  it.each([
    [
      'a conversation, on its heading',
      { opensMessage: 'm_1' },
      () => screen.findByRole('heading', { level: 2, name: /Dinner starts at seven/ }),
    ],
    [
      'a message to guests, on its Subject',
      { write: 'notReplied' },
      () => screen.findByRole('textbox', { name: 'Subject' }),
    ],
    [
      'an invitation, on its To chip',
      { invite: 'notInvited' },
      () =>
        waitFor(() => {
          const chip = document.querySelector<HTMLElement>('[data-focus="to-chip"]');
          expect(chip).not.toBeNull();
          return chip;
        }),
    ],
  ])('puts focus in %s when Guests opens it under 1024 px', async (_case, arriving, start) => {
    atOnePane();
    withSent(arriving);

    const target = await start();

    await waitFor(() => expect(document.activeElement).toBe(target));
    expect(onePaneOpen()).toBe(true);
  });

  it('opens Automatic messages in the pane, and ‹ Messages takes the address back to the list', async () => {
    atOnePane();
    onMessages();

    fireEvent.click(await screen.findByRole('link', { name: /^Automatic messages/ }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/app/events/ev_1/messages/automatic'),
    );
    expect(await screen.findByRole('region', { name: 'Automatic messages' })).toBeTruthy();
    expect(onePaneOpen()).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Messages' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/app/events/ev_1/messages'));
    expect(screen.queryByRole('region', { name: 'Automatic messages' })).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(document.querySelector('[data-focus="row:automatic"]')),
    );
  });

  it('gives Who it reached no ‹ Messages, and one bell', async () => {
    atOnePane();
    withSent();

    fireEvent.click(await screen.findByRole('button', { name: /^Dinner starts at seven/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Who it reached/ }));
    await screen.findByRole('heading', { level: 2, name: /^Reached/ });

    expect(screen.queryByRole('button', { name: 'Messages' })).toBeNull();
    expect(document.querySelectorAll('.notifications')).toHaveLength(1);
  });

  it.each([
    [
      'a conversation',
      withSent,
      () => screen.findByRole('button', { name: /^Dinner starts at seven/ }),
      () => screen.findByRole('log', { name: /Dinner starts at seven/ }),
    ],
    [
      'New message',
      () => onMessages(),
      () => screen.findByRole('button', { name: 'New' }),
      () => screen.findByRole('textbox', { name: 'Subject' }),
    ],
  ])(
    'shows %s with ‹ Messages when a desk narrows under 1024 px',
    async (_case, open, opener, shown) => {
      const width = atOnePane(false);
      open();

      fireEvent.click(await opener());
      await shown();
      expect(document.querySelector('.mg.is-one')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Messages' })).toBeNull();

      width.narrow();

      expect(onePaneOpen()).toBe(true);
      expect(await shown()).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Messages' })).toBeTruthy();
    },
  );

  it('keeps the words typed in New message across 1024 px', async () => {
    const width = atOnePane();
    onMessages();

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Subject' }), {
      target: { value: 'Parking' },
    });
    width.widen();

    expect(document.querySelector('.mg.is-one')).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Subject' })).toHaveProperty('value', 'Parking');
  });
});

describe('A long conversation opens at its newest message, and brings what the host adds into view (sc-149332)', () => {
  const PANE = 600;
  const STEP = 1000;
  const scrolled = new WeakMap<Element, number>();
  const original = {
    rect: Element.prototype.getBoundingClientRect,
  };
  const isStream = (list: Element | null): list is HTMLOListElement =>
    list instanceof HTMLOListElement && list.classList.contains('mg-stream');
  const heightOf = (item: Element) =>
    item.classList.contains('mg-system') || item.classList.contains('mg-day') ? 40 : STEP;
  const offsetOf = (list: Element, item: Element) => {
    const items = Array.from(list.children);

    return items.slice(0, items.indexOf(item)).reduce((at, one) => at + heightOf(one), 0);
  };

  beforeEach(() => {
    Object.defineProperty(HTMLOListElement.prototype, 'clientHeight', {
      configurable: true,
      get: () => PANE,
    });
    Object.defineProperty(HTMLOListElement.prototype, 'scrollHeight', {
      configurable: true,
      get(this: HTMLOListElement) {
        return Array.from(this.children).reduce((at, one) => at + heightOf(one), 0);
      },
    });
    Object.defineProperty(HTMLOListElement.prototype, 'scrollTop', {
      configurable: true,
      get(this: HTMLOListElement) {
        return scrolled.get(this) ?? 0;
      },
      set(this: HTMLOListElement, to: number) {
        scrolled.set(this, Math.min(Math.max(0, to), this.scrollHeight - this.clientHeight));
      },
    });
    Element.prototype.getBoundingClientRect = function rect(this: Element): DOMRect {
      if (isStream(this)) return { top: 100 } as DOMRect;
      const item = this.closest('.mg-stream > *');
      const list = item?.parentElement;
      if (item == null || list == null) return original.rect.call(this);
      const top = 100 + offsetOf(list, item) - list.scrollTop;
      const bottom = top + heightOf(item);

      return (
        this.closest('.mg-countdown') == null ? { top, bottom } : { top: bottom - 40, bottom }
      ) as DOMRect;
    };
  });

  afterEach(() => {
    for (const key of ['clientHeight', 'scrollHeight', 'scrollTop']) {
      Reflect.deleteProperty(HTMLOListElement.prototype, key);
    }
    Element.prototype.getBoundingClientRect = original.rect;
  });

  const FOLLOWS = ['m_2', 'm_3', 'm_4', 'm_5'];
  const followUp = (id: string) => ({
    ...SENT,
    id,
    firstLine: `Note ${id}`,
    message: `Note ${id}`,
    follows: 'm_1',
  });
  const row = ({ message: _body, deliveries, ...summary }: Record<string, unknown>) => ({
    ...summary,
    deliveries: Array.isArray(deliveries) ? deliveries.length : 0,
  });

  function longConversation(answers: Record<string, Answer> = {}) {
    const details: Record<string, Answer> = {
      'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...SENT, follows: null } }),
    };
    for (const id of FOLLOWS)
      details[`GET /api/events/ev_1/messages/${id}`] = () => json({ message: followUp(id) });

    return onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({
          messages: [
            ...FOLLOWS.map((id) => row(followUp(id))).reverse(),
            row({ ...SENT, follows: null }),
          ],
        }),
      'POST /api/events/ev_1/messages/check': () =>
        json({ people: 3, toldByEmail: 2, cantBeTold: [] }),
      ...details,
      ...answers,
    });
  }

  const stream = () => screen.getByRole('log', { name: 'Dinner starts at seven' });
  const topOf = (item: Element) => {
    const at = item.closest('.mg-stream > *');

    return at == null ? -1 : offsetOf(stream(), at);
  };
  const inView = (item: Element) => {
    const top = item.getBoundingClientRect().top - 100;

    return top >= 0 && top < PANE;
  };
  const whole = (item: Element) => {
    const { top, bottom } = item.getBoundingClientRect();

    return top >= 100 && bottom <= 100 + PANE;
  };
  const scrollUp = () => {
    stream().scrollTop = 0;
    fireEvent.scroll(stream());
  };

  async function opened(): Promise<void> {
    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    await within(await screen.findByRole('log', { name: 'Dinner starts at seven' })).findByText(
      'Note m_5',
    );
  }

  async function checked(): Promise<HTMLElement> {
    fireEvent.change(await screen.findByRole('textbox', { name: 'Write a follow-up' }), {
      target: { value: 'G' },
    });
    writeMessage(await screen.findByRole('textbox', { name: 'Message' }), 'Gates open at six');
    scrollUp();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    return screen.findByRole('alertdialog');
  }

  it('opens at the start of its newest message, never at its oldest', async () => {
    longConversation();
    await opened();

    const newest = stream().querySelector('[data-newest="m_5"]');
    await waitFor(() => expect(stream().scrollTop).toBe(topOf(newest!)));
    expect(stream().scrollTop).toBeGreaterThan(0);
  });

  it('brings the check into view from a host scrolled up, and Change it back to the newest message', async () => {
    longConversation();
    await opened();

    const check = await checked();
    await waitFor(() => expect(inView(check)).toBe(true));
    await waitFor(() => expect(stream().scrollTop).toBe(topOf(check)));

    scrollUp();
    fireEvent.click(within(check).getByRole('button', { name: 'Change it' }));
    const newest = stream().querySelector('[data-newest="m_5"]');
    await waitFor(() => expect(stream().scrollTop).toBe(topOf(newest!)));
  });

  it('keeps the check in view with its Not sent line when Send to 3 people fails', async () => {
    longConversation({
      'POST /api/events/ev_1/messages': () => Promise.reject(new TypeError('offline')),
    });
    await opened();

    const check = await checked();
    fireEvent.click(within(check).getByRole('button', { name: 'Send to 3 people' }));
    const line = await screen.findByText('Not sent. Check your connection and try again.');

    expect(inView(line)).toBe(true);
    expect(inView(check)).toBe(true);
  });

  async function counting(): Promise<Record<string, unknown>> {
    const sent: Record<string, unknown> = {
      ...followUp('m_6'),
      firstLine: 'Gates open at six',
      message: 'Gates open at six',
      state: 'countdown',
      goes: 'countdown',
      sendsAt: new Date(Date.now() + 10_000).toISOString(),
      reached: 0,
      deliveries: [],
    };
    longConversation({
      'POST /api/events/ev_1/messages': () =>
        json({ id: 'm_6', queued: {}, notSent: {}, goesAt: null }, 202),
      'GET /api/events/ev_1/messages/m_6': () => json({ message: sent }),
    });
    await opened();

    const check = await checked();
    fireEvent.click(within(check).getByRole('button', { name: 'Send to 3 people' }));
    const cancel = await within(stream()).findByRole('button', { name: 'Cancel' });
    await waitFor(() => expect(inView(cancel)).toBe(true));

    return sent;
  }

  it('brings the countdown and its Cancel into view, and leaves a host who scrolled up where they are as it ticks', async () => {
    await counting();

    scrollUp();
    const was = document.querySelector('.mg-countdown-words')?.textContent;
    await waitFor(
      () => expect(document.querySelector('.mg-countdown-words')?.textContent).not.toBe(was),
      { timeout: 2500 },
    );
    expect(stream().scrollTop).toBe(0);
  });

  it('brings a follow-up taller than the pane to its countdown and Cancel whole, its start above the pane', async () => {
    await counting();

    const countdown = stream().querySelector('.mg-countdown')!;
    const start = stream().querySelector('[data-newest="m_6"]')!;
    await waitFor(() => expect(whole(countdown)).toBe(true));
    expect(stream().scrollTop).toBe(stream().scrollHeight - PANE);
    expect(topOf(start)).toBeLessThan(stream().scrollTop);
  });

  it("keeps Sending… where the countdown was for a host who stayed, and lands Cancel's focus without scrolling", async () => {
    const sent = await counting();
    const foot = stream().scrollHeight - PANE;
    await waitFor(() => expect(stream().scrollTop).toBe(foot));
    fireEvent.scroll(stream());
    within(stream()).getByRole('button', { name: 'Cancel' }).focus();
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');

    sent.state = 'sending';
    vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
    vi.setSystemTime(Date.now() + 11_000);
    await waitFor(() =>
      expect(stream().querySelector('.mg-sending')?.textContent).toBe('Sending…'),
    );
    vi.useRealTimers();

    expect(stream().scrollTop).toBe(stream().scrollHeight - PANE);
    await waitFor(() => expect(document.activeElement?.classList).toContain('mg-bubble'));
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    focus.mockRestore();
  });

  it("leaves a host who scrolled up where they are when Sending… takes the countdown's place", async () => {
    const sent = await counting();

    scrollUp();
    sent.state = 'sending';
    vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
    vi.setSystemTime(Date.now() + 11_000);
    await waitFor(() =>
      expect(stream().querySelector('.mg-sending')?.textContent).toBe('Sending…'),
    );
    vi.useRealTimers();

    expect(stream().querySelector('.mg-countdown')).toBeNull();
    expect(stream().scrollTop).toBe(0);
  });
});

it.each([true, false])(
  'reads and marks a message to many (can manage: %s, sc-3976)',
  async (manage) => {
    const permissions = manage ? OWNER_PERMISSIONS : ['messages.read'];
    signedInTo = membership({ id: 'org_1', name: 'Ìrè Events', permissions });
    const message = { ...SENT, state: 'sent', follows: null };
    const followUp = { ...message, id: 'm_2', follows: 'm_1' };
    const newer = {
      ...message,
      id: 'm_3',
      firstLine: 'Transport',
      sentAt: '2030-11-11T19:42:00+01:00',
    };
    const row = (item: typeof message | typeof followUp) => ({
      ...item,
      deliveries: item.deliveries.length,
    });
    const marker = { by: 'Folake Adeyemi', at: '2030-11-12T08:41:00Z' };
    let done = manage ? null : marker;
    const path = '/api/events/ev_1/conversations/message%3Am_1/done';
    const requests = onMessages(
      {
        'GET /api/events/ev_1/messages': () =>
          json({ messages: [row(followUp), row(newer), row(message)] }),
        'GET /api/events/ev_1/messages/m_1': () => json({ message }),
        'GET /api/events/ev_1/messages/m_2': () => json({ message: followUp }),
        'GET /api/events/ev_1/conversations': () =>
          json({
            waiting: 0,
            notMatched: 0,
            conversations: [
              {
                key: 'message:m_1',
                kind: 'message',
                messageId: 'm_2',
                at: followUp.sentAt,
                section: done == null ? 'needsYou' : 'done',
                tag: done == null ? 'notReached' : null,
                notReached: done == null ? 3 : null,
                done,
              },
            ],
          }),
        [`PUT ${path}`]: () => {
          done = marker;
          return new Response(null, { status: 204 });
        },
        [`DELETE ${path}`]: () => {
          done = null;
          return new Response(null, { status: 204 });
        },
      },
      { permissions },
    );
    const title = /^Dinner starts at seven,/u;
    const attribution = 'Done by Folake Adeyemi at 09:41.';
    const doneRows = () => within(screen.getByRole('region', { name: 'Done' }));

    if (manage) {
      const missed = await within(
        await screen.findByRole('region', { name: /^Needs you/u }),
      ).findByRole('button', { name: title });
      expect(missed.getAttribute('aria-label')).toContain('Not reached · 3');
      expect(within(missed).getByText('Not reached · 3').classList.contains('is-waiting')).toBe(
        true,
      );
      fireEvent.click(missed);
      const mark = await screen.findByRole('button', { name: 'Mark as done' });
      const actions = mark.closest<HTMLElement>('.mg-head-acts')!;
      expect(within(actions).getByRole('button', { name: /^Notifications/u })).toBeTruthy();
      expect(mark.getAttribute('aria-keyshortcuts')).toBe('E');
      mark.focus();
      fireEvent.keyDown(mark, { key: 'e' });
    } else {
      fireEvent.click(await screen.findByRole('button', { name: title }));
    }

    const stream = await screen.findByRole('log', { name: 'Dinner starts at seven' });
    expect(await within(stream).findByText(attribution)).toBeTruthy();
    expect(doneRows().getAllByRole('button')[0]).toBe(
      doneRows().getByRole('button', { name: title }),
    );
    expect(
      doneRows().getByRole('button', { name: title }).getAttribute('aria-label'),
    ).not.toContain('Not reached');

    if (manage) {
      const mark = screen.getByRole('button', { name: 'Mark as waiting' });
      mark.focus();
      fireEvent.keyDown(mark, { key: 'e' });
      const reopened = await screen.findByRole('region', { name: /^Needs you/u });
      expect(
        within(reopened).getByRole('button', { name: title }).getAttribute('aria-label'),
      ).toContain('Not reached · 3');
      expect(within(stream).queryByText(attribution)).toBeNull();
      expect(requests.filter(({ line }) => line.endsWith(path)).map(({ line }) => line)).toEqual([
        `PUT ${path}`,
        `DELETE ${path}`,
      ]);
    } else {
      expect(screen.queryByRole('button', { name: /Mark as (waiting|done)/u })).toBeNull();
      fireEvent.keyDown(stream, { key: 'e' });
      expect(requests.some(({ line }) => line.endsWith(path))).toBe(false);
    }
  },
);

it('uses the open conversation’s action for E even before the list has caught up (sc-3976)', async () => {
  const conversationPath = '/api/events/ev_1/conversations/guest%3Ag_1';
  const donePath = `${conversationPath}/done`;
  let finishLoading: (() => void) | undefined;
  const loaded = new Promise<void>((resolve) => {
    finishLoading = resolve;
  });
  const sent = onMessages(
    {
      [`GET ${conversationPath}`]: async () => {
        await loaded;

        return json({
          key: 'guest:g_1',
          kind: 'guest',
          guestId: 'g_1',
          name: 'Marta Silva',
          done: { by: 'Ana Silva', at: '2026-12-14T13:00:00Z' },
          items: [],
          noticeChannels: [],
        });
      },
      'POST /api/events/ev_1/conversations/guest:g_1/answer/check': () =>
        json({ channels: [], cantBeTold: [] }),
      [`DELETE ${donePath}`]: () => new Response(null, { status: 204 }),
    },
    {},
    null,
    '/app/events/ev_1/messages?guest=g_1',
  );

  await waitFor(() =>
    expect(sent.some(({ line }) => line === `GET ${conversationPath}`)).toBe(true),
  );
  const title = await screen.findByRole('heading', { level: 1, name: 'Messages' });
  title.focus();
  const handledWhileLoading = !fireEvent.keyDown(title, { key: 'e' });

  finishLoading?.();
  const markWaiting = await screen.findByRole('button', { name: 'Mark as waiting' });
  markWaiting.focus();
  fireEvent.keyDown(markWaiting, { key: 'e' });
  await waitFor(() =>
    expect(sent.filter(({ line }) => line.endsWith(donePath)).map(({ line }) => line)).toEqual([
      `DELETE ${donePath}`,
    ]),
  );
  expect(handledWhileLoading).toBe(false);
});

it.each([
  {
    key: 'guest:g_1',
    body: { kind: 'guest', guestId: 'g_1', name: 'Marta Silva' },
    heading: 'Marta Silva',
    violet: true,
  },
  {
    key: 'sender:inbound',
    body: { kind: 'sender', senderId: 'inbound', address: 'unmatched@example.com' },
    heading: 'unmatched@example.com',
    violet: false,
  },
])(
  'tints a Done conversation’s header avatar Violet only for a guest (violet: $violet, sc-193870)',
  async ({ key, body, heading, violet }) => {
    const conversation = {
      key,
      ...body,
      at: '2026-12-14T12:00:00Z',
      channel: 'email',
      firstLine: 'Can I park?',
      section: 'done',
      tag: null,
      done: { by: 'Ana Silva', at: '2026-12-14T13:00:00Z' },
    };
    onMessages({
      'GET /api/events/ev_1/conversations': () =>
        json({ waiting: 0, notMatched: 0, conversations: [conversation] }),
      [`GET /api/events/ev_1/conversations/${encodeURIComponent(key)}`]: () =>
        json({ ...conversation, items: [], noticeChannels: [] }),
      [`POST /api/events/ev_1/conversations/${key}/answer/check`]: () =>
        json({ channels: [], cantBeTold: [] }),
    });

    fireEvent.click(
      await within(await screen.findByRole('region', { name: 'Done' })).findByRole('button', {
        name: new RegExp(heading.replace('.', '\\.'), 'u'),
      }),
    );
    const title = await screen.findByRole('heading', { level: 2, name: heading });
    const avatar = title.closest('.mg-head')!.querySelector('.mg-avatar')!;
    expect(avatar.classList.contains('is-unread')).toBe(violet);
  },
);

it('moves only the chosen sender when two redacted senders are attached (sc-3976)', async () => {
  const words = { type: 'theirs', kind: 'message', channel: 'email', attachmentsDropped: 0 };
  const sender = { channel: 'email', matched: 'byHand', sharedBy: 0 };
  const move = 'PUT /api/events/ev_1/conversations/guest:g_kwame/senders/first';
  const sent = onMessages(
    {
      'GET /api/events/ev_1/conversations/guest%3Ag_kwame': () =>
        json({
          key: 'guest:g_kwame',
          kind: 'guest',
          guestId: 'g_kwame',
          name: 'Kwame Mensah',
          done: null,
          items: [
            { ...words, id: 'first', at: '2026-12-14T08:52:00Z', text: 'First question' },
            { ...words, id: 'second', at: '2026-12-14T09:14:00Z', text: 'Second question' },
          ],
          senders: [
            { ...sender, senderId: 'first' },
            { ...sender, senderId: 'second' },
          ],
          noticeChannels: [],
        }),
      'GET /api/events/ev_1/messages/guests': () =>
        json({ guests: [{ id: 'g_ada', name: 'Ada Obi' }] }),
      'POST /api/events/ev_1/conversations/guest:g_kwame/answer/check': () =>
        json({ channels: [], cantBeTold: [] }),
      [move]: () => new Response(null, { status: 204 }),
    },
    {},
    null,
    '/app/events/ev_1/messages?guest=g_kwame',
  );

  fireEvent.click(await screen.findByRole('button', { name: 'Change guest' }));
  const dialog = screen.getByRole('dialog', { name: 'Who is this?' });
  const picker = within(dialog);
  expect(dialog.querySelector('.mg-pick-sender')).toBeNull();
  const latest = picker.getByRole('radio', { name: /Email address 2/u });
  expect(latest).toHaveProperty('checked', true);
  fireEvent.click(picker.getByRole('radio', { name: /Email address 1/u }));
  fireEvent.click(await picker.findByRole('radio', { name: 'Ada Obi' }));
  expect(
    picker.getByText(/Existing and future messages from this email address will move to Ada Obi/u),
  ).toBeTruthy();
  expect(sent.some(({ line }) => line.startsWith('PUT '))).toBe(false);
  fireEvent.click(picker.getByRole('button', { name: 'This is Ada Obi' }));
  await waitFor(() =>
    expect(sent).toContainEqual(
      expect.objectContaining({ line: move, body: { guestId: 'g_ada' } }),
    ),
  );
});

describe('The answer line for a guest with or without a name (sc-3976)', () => {
  it.each([
    {
      name: null,
      channels: ['whatsapp'],
      line: 'Your answer goes on their page. Soirely tells them by WhatsApp.',
    },
    { name: null, channels: [], line: 'Your answer goes on their page.' },
    {
      name: 'Marta Silva',
      channels: ['whatsapp'],
      line: 'Your answer goes on Marta Silva’s page. Soirely tells them by WhatsApp.',
    },
    { name: 'Marta Silva', channels: [], line: 'Your answer goes on Marta Silva’s page.' },
  ])('shows "$line"', async ({ name, channels, line }) => {
    let answer: unknown = null;
    onMessages(
      {
        'GET /api/events/ev_1/conversations': () =>
          json({ waiting: 0, notMatched: 0, conversations: [] }),
        'GET /api/events/ev_1/conversations/guest%3Ag_1': () =>
          json({
            key: 'guest:g_1',
            kind: 'guest',
            guestId: 'g_1',
            name,
            done: null,
            items: answer == null ? [] : [answer],
            noticeChannels: channels,
          }),
        'POST /api/events/ev_1/conversations/guest:g_1/answer/check': () =>
          json({ channels, cantBeTold: [] }),
        'POST /api/events/ev_1/conversations/guest:g_1/answer': (body) => {
          answer = {
            id: 'answer',
            type: 'answer',
            text: (body as { message: string }).message,
            sentBy: 'Ana Silva',
            at: '2026-12-14T13:00:00Z',
            deliveries: [],
            pageSeenAt: null,
          };
          return json({ id: 'answer', queued: {}, notSent: {}, held: false }, 202);
        },
      },
      {},
      null,
      '/app/events/ev_1/messages?guest=g_1',
    );

    expect(await screen.findByText(line)).toBeDefined();

    const noNotice = screen.queryByText(
      'No channel can tell them. They see your answer when they next open their page.',
    );
    if (channels.length === 0) expect(noNotice?.previousElementSibling?.textContent).toBe(line);
    else expect(noNotice).toBeNull();

    if (name == null && channels.length === 0) {
      expect(screen.queryByText('Tell them now by:')).toBeNull();
      fireEvent.change(screen.getByRole('textbox', { name: 'Your answer' }), {
        target: { value: 'There is space for one car.' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      const conversation = within(screen.getByRole('log', { name: 'Unnamed guest' }));
      const sent = (await conversation.findByText('There is space for one car.')).closest('li')!;
      expect(within(sent).getByText('On the guest’s page')).toBeTruthy();
      expect(within(sent).getByText(/^Ana Silva ·/u)).toBeTruthy();
      expect(Array.from(sent.querySelectorAll('.mg-meta'), (line) => line.textContent)).toEqual([
        expect.stringMatching(/^On the guest’s page·Ana Silva · \S+·Not seen yet$/u),
      ]);
    }
  });

  it('gives an unnamed guest’s refusal and offers only the channel that can tell them', async () => {
    onMessages(
      {
        'GET /api/events/ev_1/conversations': () =>
          json({ waiting: 0, notMatched: 0, conversations: [] }),
        'GET /api/events/ev_1/conversations/guest%3Ag_1': () =>
          json({
            key: 'guest:g_1',
            kind: 'guest',
            guestId: 'g_1',
            name: null,
            done: null,
            items: [],
            noticeChannels: ['whatsapp'],
          }),
        'POST /api/events/ev_1/conversations/guest:g_1/answer/check': (body) => {
          const { channels } = body as { channels?: string[] };
          return channels == null
            ? json({
                channels: ['whatsapp'],
                cantBeTold: [
                  {
                    guestId: 'g_1',
                    reasons: [{ channel: 'whatsapp', reason: 'no_whatsapp_consent' }],
                  },
                ],
              })
            : json({ channels, cantBeTold: [], toldByEmail: 1, toldByTexts: 0 });
        },
      },
      {},
      null,
      '/app/events/ev_1/messages?guest=g_1',
    );

    expect(
      await screen.findByText(
        'Your answer goes on their page. Soirely cannot tell them by WhatsApp.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByText('Has not agreed to WhatsApp').querySelector('.mg-mark.is-notsent'),
    ).toBeTruthy();
    const email = await screen.findByRole('button', { name: 'Tell them now by email' });
    expect(screen.getAllByRole('button', { name: /^Tell them now by/u })).toEqual([email]);
    fireEvent.click(email);
    expect(
      await screen.findByText('Your answer goes on their page. Soirely tells them by email.'),
    ).toBeTruthy();
    expect(screen.queryByText('Has not agreed to WhatsApp')).toBeNull();
  });
});

describe('Guest conversation review cases (sc-3976)', () => {
  const listPath = 'GET /api/events/ev_1/conversations';
  const guestPath = 'GET /api/events/ev_1/conversations/guest%3Ag_1';
  const checkPath = 'POST /api/events/ev_1/conversations/guest:g_1/answer/check';
  const answerPath = 'POST /api/events/ev_1/conversations/guest:g_1/answer';
  const at = '2026-12-14T13:00:00Z';
  const guest = {
    key: 'guest:g_1',
    kind: 'guest',
    guestId: 'g_1',
    name: 'Marta Silva',
    done: null,
    items: [],
    noticeChannels: [],
  };
  const row = { ...guest, at, firstLine: 'Can I park?', channel: 'email', tag: null };
  const check = {
    cantBeTold: [],
    textsHeld: 0,
    whatsAppHeld: 0,
    textsWaiting: 0,
    whatsAppWaiting: 0,
    toldByEmail: 0,
    toldByTexts: 0,
    toldByWhatsApp: 0,
  };
  const draft = 'There is space for one car.';
  const answerField = () => screen.getByRole('textbox', { name: 'Your answer' });
  const send = () => fireEvent.click(screen.getByRole('button', { name: 'Send' }));

  it.each([
    [
      '2026-11-02T20:40:00Z',
      'Texted STOP on Mon, Nov 2 at 21:40. Texting START brings texts back.',
    ],
    [null, 'Stopped texts'],
  ])('shows the SMS refusal for stop time %s', async (smsStopAt, words) => {
    onMessages(
      {
        [listPath]: () => json({ waiting: 0, notMatched: 0, conversations: [] }),
        [guestPath]: () => json({ ...guest, noticeChannels: ['sms'] }),
        [checkPath]: (body) =>
          (body as { channels?: string[] }).channels == null
            ? json({
                ...check,
                channels: ['sms'],
                smsStopAt,
                cantBeTold: [
                  { guestId: 'g_1', reasons: [{ channel: 'sms', reason: 'opted_out' }] },
                ],
              })
            : json({ ...check, toldByEmail: 1 }),
      },
      {},
      null,
      '/app/events/ev_1/messages?guest=g_1',
    );

    expect((await screen.findByText(words)).querySelector('.mg-mark.is-optout')).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Tell them now by email' })).toBeTruthy();
  });
  const stream = () => within(screen.getByRole('log', { name: guest.name }));

  function openGuest(
    answers: Record<string, Answer>,
    channels: string[],
    event: Record<string, unknown> = {},
  ) {
    return onMessages(
      { [guestPath]: () => json({ ...guest, noticeChannels: channels }), ...answers },
      event,
      null,
      '/app/events/ev_1/messages?guest=g_1',
    );
  }

  it.each([
    {
      event: { phase: 'draft', status: 'draft' },
      reason: 'This event is a draft. Make it live to write to your guests.',
    },
    {
      event: { phase: 'finished', concludedAt: '2025-01-01T00:00:00Z' },
      reason:
        'This event finished more than 30 days ago, so you can no longer write to its guests.',
    },
  ])('describes the disabled guest reply in the composer: $reason', async ({ event, reason }) => {
    const requests = openGuest(
      {
        [listPath]: () => json({ waiting: 1, notMatched: 0, conversations: [row] }),
      },
      ['email'],
      event,
    );

    const answer = await screen.findByRole('textbox', { name: 'Your answer' });
    const composer = within(answer.closest('form')!);
    const shown = composer.getByText(reason).closest('p');
    const sendButton = composer.getByRole('button', { name: 'Send' });
    expect(shown?.querySelector('svg')).toBeTruthy();
    expect(answer).toHaveProperty('disabled', true);
    expect(sendButton.getAttribute('aria-disabled')).toBe('true');
    for (const control of [answer, sendButton]) {
      expect(document.getElementById(control.getAttribute('aria-describedby')!)).toBe(shown);
    }
    expect(composer.queryByText(/Your answer goes on|Soirely tells them/)).toBeNull();
    expect(requests.some(({ line }) => line === checkPath)).toBe(false);
  });

  it.each([
    ['marta@example.test', 'marta@example.test'],
    ['+525512345678', '+52 55 1234 5678'],
  ])('shows the single guest contact %s above the conversation', async (address, contact) => {
    openGuest(
      {
        [listPath]: () => json({ waiting: 0, notMatched: 0, conversations: [] }),
        [guestPath]: () => json({ ...guest, address }),
        [checkPath]: () => json({ ...check, channels: [] }),
      },
      [],
    );
    const heading = await screen.findByRole('heading', { name: guest.name, level: 2 });
    expect(within(heading.closest('header')!).getByText(contact)).toBeTruthy();
  });

  it('uses the conversation triage for E while the list and manual mark still show the old state', async () => {
    let answered = false;
    let wroteAgain = false;
    const reply = {
      id: 'follow-up',
      type: 'theirs',
      kind: 'message',
      channel: 'email',
      at: '2026-12-14T14:00:00Z',
      text: 'Can I bring another car?',
      attachmentsDropped: 0,
    };
    const requests = openGuest(
      {
        [listPath]: () =>
          json({ waiting: 1, notMatched: 0, conversations: [{ ...row, section: 'needsYou' }] }),
        [guestPath]: () =>
          json({
            ...guest,
            done: answered && !wroteAgain ? { by: 'Ana Silva', at } : null,
            triage: answered && !wroteAgain ? null : 'markDone',
            items: [
              ...(answered
                ? [{ id: 'answer', type: 'answer', text: draft, at, deliveries: [] }]
                : []),
              ...(wroteAgain ? [reply] : []),
            ],
          }),
        [checkPath]: () => json({ ...check, channels: [] }),
        [answerPath]: () => {
          answered = true;
          return json({ id: 'answer', queued: {}, notSent: {}, held: false }, 202);
        },
      },
      [],
    );

    await screen.findByRole('button', { name: 'Mark as done' });
    fireEvent.change(answerField(), { target: { value: draft } });
    send();

    await stream().findByText(draft);
    expect(screen.queryByRole('button', { name: /Mark as (done|waiting)/u })).toBeNull();
    const heading = screen.getByRole('heading', { level: 1, name: 'Messages' });
    heading.focus();
    expect(fireEvent.keyDown(heading, { key: 'e' })).toBe(true);
    expect(requests.some(({ line }) => line.endsWith('/done'))).toBe(false);

    wroteAgain = true;
    act(() => hubMessage(realtimeTopic('EventReplies', 'ev_1'))?.({}));
    expect(await stream().findByText(reply.text)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mark as done' })).toBeTruthy();
  });

  it('keeps the French conversation actions and bell together with a long guest name and address', async () => {
    const name = 'Marie-Christine Delacroix-Beaumont de Saint-Exupéry';
    const address = 'marie-christine.delacroix-beaumont@cabinet-saintexupery-avocats.fr';
    await act(() => i18next.changeLanguage('fr'));

    try {
      openGuest(
        {
          [listPath]: () =>
            json({
              waiting: 1,
              notMatched: 0,
              conversations: [{ ...row, name, section: 'needsYou' }],
            }),
          [guestPath]: () =>
            json({
              ...guest,
              name,
              address,
              senders: [
                { senderId: 'inbound', channel: 'email', address, matched: 'shared', sharedBy: 2 },
              ],
            }),
          [checkPath]: () => json({ ...check, channels: [] }),
        },
        [],
      );

      const heading = await screen.findByRole('heading', { name, level: 2 });
      const header = heading.closest('header')!;
      const words = within(header).getByText((line) => line.startsWith(address));
      const markDone = await within(header).findByRole('button', {
        name: 'Marquer comme terminée',
      });
      const actions = markDone.closest<HTMLElement>('.mg-head-acts')!;

      expect(heading.parentElement?.contains(words)).toBe(true);
      expect(within(actions).getByRole('button', { name: 'Changer d’invité' })).toBeTruthy();
      expect(
        actions.lastElementChild?.contains(
          within(header).getByRole('button', { name: /^Notifications/u }),
        ),
      ).toBe(true);
      expect(screen.getByRole('textbox', { name: 'Votre réponse' })).toBeTruthy();
    } finally {
      await act(() => i18next.changeLanguage('en'));
    }
  });

  it.each([
    ['page', 'On the guest’s page'],
    ['email', 'Email'],
  ])('names the %s channel in the guest thread and list preview', async (channel, label) => {
    const text = 'Can I bring another car?';
    openGuest(
      {
        [listPath]: () =>
          json({
            waiting: 1,
            notMatched: 0,
            conversations: [{ ...row, channel, firstLine: text, section: 'needsYou' }],
          }),
        [guestPath]: () =>
          json({
            ...guest,
            items: [
              {
                id: 'question',
                type: 'theirs',
                kind: 'message',
                channel,
                at,
                text,
                attachmentsDropped: 0,
              },
            ],
          }),
        [checkPath]: () => json({ ...check, channels: [] }),
      },
      [],
      { timeZone: 'Asia/Kathmandu' },
    );

    expect(await screen.findByText(`${label} · ${text}`)).toBeTruthy();
    const conversation = within(await screen.findByRole('log', { name: guest.name }));
    expect(await conversation.findByText(`${label} · 18:45`)).toBeTruthy();
  });

  it('shows the first look in the event zone alongside the sender of a page-only answer', async () => {
    openGuest(
      {
        [guestPath]: () =>
          json({
            ...guest,
            items: [
              {
                id: 'answer',
                type: 'answer',
                at,
                text: draft,
                sentBy: 'Ana Silva',
                deliveries: [],
                pageSeenAt: '2026-12-14T13:11:00Z',
              },
            ],
          }),
        [checkPath]: () => json({ ...check, channels: [] }),
      },
      [],
      { timeZone: 'Asia/Kathmandu' },
    );

    const answer = (await screen.findByText(draft)).closest('li')!;
    expect(Array.from(answer.querySelectorAll('.mg-meta'), (line) => line.textContent)).toEqual([
      'On the guest’s page·Ana Silva · 18:45·Seen 18:56',
    ]);
  });

  it('asks before stopping page writing and lets the guest write again immediately', async () => {
    const path = 'PUT /api/events/ev_1/conversations/guest%3Ag_1/page-writing';
    const requests = openGuest(
      {
        [checkPath]: () => json({ ...check, channels: [] }),
        [path]: (body) =>
          json({
            stop: (body as { stopped: boolean }).stopped
              ? { at, by: 'Ana Silva', byYou: true }
              : null,
          }),
      },
      [],
    );

    fireEvent.click(await screen.findByRole('button', { name: 'More actions' }));
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Stop Marta Silva writing from their page…' }),
    );
    const confirm = within(
      await screen.findByRole('alertdialog', { name: 'Stop Marta Silva writing from their page?' }),
    );
    expect(requests.some(({ line }) => line === path)).toBe(false);
    fireEvent.click(confirm.getByRole('button', { name: 'Stop' }));
    expect(await screen.findByText(/^You stopped them writing from their page on/u)).toBeTruthy();
    expect(answerField()).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Let them write again' }));
    await waitFor(() =>
      expect(screen.queryByText(/^You stopped them writing from their page on/u)).toBeNull(),
    );
    expect(requests.filter(({ line }) => line === path).map(({ body }) => body)).toEqual([
      { stopped: true },
      { stopped: false },
    ]);
  });

  it.each([
    [500, 'Not sent. Try again in a moment.'],
    [403, 'Nothing was sent. Your role does not include the permission this needs.'],
    [null, 'Soirely could not confirm this was sent. Press Send again. Nobody is told twice.'],
  ])(
    'keeps a rejected Reply in the box (%s) and retries with the same key',
    async (status, line) => {
      let sent = false;
      let attempts = 0;
      const requests = openGuest(
        {
          [guestPath]: () =>
            json({
              ...guest,
              items: sent
                ? [{ id: 'answer', type: 'answer', text: draft, at, deliveries: [] }]
                : [],
            }),
          [checkPath]: () => json({ ...check, channels: [] }),
          [answerPath]: () => {
            if (++attempts === 1) {
              if (status == null) throw new TypeError('Response lost');
              return json({ title: 'Rejected' }, status);
            }
            sent = true;
            return json({ id: 'answer', queued: {}, notSent: {}, held: false }, 202);
          },
        },
        [],
      );

      await screen.findByRole('log', { name: guest.name });
      fireEvent.change(answerField(), { target: { value: draft } });
      const button = screen.getByRole('button', { name: 'Send' });
      button.focus();
      send();

      expect((await screen.findByRole('alert')).textContent).toBe(line);
      expect(document.activeElement).toBe(button);
      expect(answerField()).toHaveProperty('value', draft);
      expect(stream().queryByText(draft)).toBeNull();

      send();
      await waitFor(() => expect(answerField()).toHaveProperty('value', ''));
      expect(screen.queryByText(line)).toBeNull();
      expect(await stream().findByText(draft)).toBeTruthy();
      const keys = requests
        .filter(({ line }) => line === answerPath)
        .map(({ idempotencyKey }) => idempotencyKey);
      expect(keys).toEqual([expect.any(String), keys[0]]);
    },
  );

  it.each([
    {
      status: 409,
      code: 'event_state_invalid',
      phase: 'draft',
      line: 'This event is a draft. Make it live to write to your guests.',
    },
    {
      status: 409,
      code: 'event_state_invalid',
      phase: 'finished',
      line: 'This event finished more than 30 days ago, so you can no longer write to its guests.',
    },
    {
      status: 404,
      code: 'not_found',
      title: 'Not found',
      line: 'Nothing was sent. This event is not available.',
    },
  ])('shows why Reply was refused: $line', async ({ status, code, phase, line, title = line }) => {
    openGuest(
      {
        [checkPath]: () => json({ ...check, channels: [] }),
        [answerPath]: () =>
          new Response(
            JSON.stringify({ type: `https://soirely.com/errors/${code}`, title, status, phase }),
            { status, headers: { 'Content-Type': 'application/problem+json' } },
          ),
      },
      [],
    );

    await screen.findByRole('log', { name: guest.name });
    fireEvent.change(answerField(), { target: { value: draft } });
    send();

    expect((await screen.findByRole('alert')).textContent).toBe(line);
    expect(answerField()).toHaveProperty('value', draft);
    expect(stream().queryByText(draft)).toBeNull();
  });

  it.each([
    {
      action: 'Mark as done',
      done: false,
      online: true,
      line: 'Not marked done. It is still in Needs you. Try again in a moment.',
    },
    {
      action: 'Mark as done',
      done: false,
      online: false,
      line: 'Not marked done. It is still in Needs you. Check your connection and try again.',
    },
    {
      action: 'Mark as waiting',
      done: true,
      online: true,
      line: 'Not marked as waiting. It is still in Done. Try again in a moment.',
    },
  ])(
    'reports a failed $action through E (online: $online)',
    async ({ action, done, online, line }) => {
      const connection = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
      try {
        const mark = `${done ? 'DELETE' : 'PUT'} /api/events/ev_1/conversations/guest%3Ag_1/done`;
        const marked = done ? { by: 'Ana Silva', at } : null;
        const requests = openGuest(
          {
            [listPath]: () =>
              json({
                waiting: done ? 0 : 1,
                notMatched: 0,
                conversations: [{ ...row, done: marked, section: done ? 'done' : 'needsYou' }],
              }),
            [guestPath]: () => json({ ...guest, done: marked }),
            [checkPath]: () => json({ ...check, channels: [] }),
            [mark]: () => json({ title: 'Rejected' }, 500),
          },
          [],
        );

        const button = await screen.findByRole('button', { name: action });
        button.focus();
        fireEvent.keyDown(button, { key: 'e' });

        expect((await screen.findByRole('alert')).textContent).toBe(line);
        expect(requests.some(({ line }) => line === mark)).toBe(online);
        expect(document.activeElement).toBe(button);
        expect(
          within(screen.getByRole('region', { name: done ? 'Done' : /^Needs you/u })).getByRole(
            'button',
            { name: /Marta Silva/u },
          ),
        ).toBeTruthy();
      } finally {
        connection.mockRestore();
      }
    },
  );

  it('keeps the guest selected after a refusal and opens the conversation after retry', async () => {
    const address = 'unmatched@example.com';
    const sender = {
      key: 'sender:inbound',
      kind: 'sender',
      senderId: 'inbound',
      address,
      at,
      channel: 'email',
      firstLine: 'Can I park?',
      section: 'needsYou',
      tag: 'notMatched',
      done: null,
    };
    const match = 'PUT /api/events/ev_1/conversations/sender:inbound/guest';
    let attempts = 0;
    const requests = onMessages({
      [listPath]: () => json({ waiting: 0, notMatched: 1, conversations: [sender] }),
      'GET /api/events/ev_1/conversations/sender%3Ainbound': () =>
        json({ ...sender, items: [], noticeChannels: [] }),
      'GET /api/events/ev_1/messages/guests': () =>
        json({ guests: [{ id: 'g_1', name: guest.name }] }),
      [guestPath]: () => json(guest),
      [checkPath]: () => json({ ...check, channels: [] }),
      [match]: () =>
        ++attempts === 1 ? json({ title: 'Forbidden' }, 403) : new Response(null, { status: 204 }),
    });

    fireEvent.click(await screen.findByRole('button', { name: /unmatched@example\.com/u }));
    fireEvent.click(await screen.findByRole('button', { name: 'Choose the guest' }));
    const picker = within(screen.getByRole('dialog', { name: 'Who is this?' }));
    expect(picker.getByText(address)).toBeTruthy();
    fireEvent.click(await picker.findByRole('radio', { name: guest.name }));
    expect(requests.some(({ line }) => line === match)).toBe(false);
    fireEvent.click(picker.getByRole('button', { name: 'This is Marta Silva' }));

    expect((await picker.findByRole('alert')).textContent).toBe(
      `Not saved. ${address} is still not matched to a guest. Your role does not include the permission this needs.`,
    );
    expect(picker.getByRole('radio', { name: guest.name })).toHaveProperty('checked', true);

    fireEvent.click(picker.getByRole('button', { name: 'This is Marta Silva' }));
    expect(await screen.findByRole('log', { name: guest.name })).toBeTruthy();
    expect(requests).toContainEqual(
      expect.objectContaining({ line: match, body: { guestId: 'g_1' } }),
    );
  });

  it.each([
    { address: '+447700900412', line: '+44 7700 900412' },
    { address: null, line: undefined },
  ])('shows the sender line only for a visible number ($address)', async ({ address, line }) => {
    openGuest(
      {
        [guestPath]: () =>
          json({
            ...guest,
            senders: [
              { senderId: 'inbound', channel: 'sms', address, matched: 'shared', sharedBy: 2 },
            ],
          }),
        [checkPath]: () => json({ ...check, channels: [] }),
      },
      [],
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Change guest' }));
    const dialog = screen.getByRole('dialog', { name: 'Who is this?' });
    expect(dialog.querySelector('.mg-pick-sender')?.textContent).toBe(line);
  });

  it('keeps Change guest open with the pick when the move is unconfirmed', async () => {
    const move = 'PUT /api/events/ev_1/conversations/guest:g_1/senders/inbound';
    const requests = openGuest(
      {
        [guestPath]: () =>
          json({
            ...guest,
            senders: [{ senderId: 'inbound', channel: 'email', matched: 'byHand', sharedBy: 0 }],
          }),
        'GET /api/events/ev_1/messages/guests': () =>
          json({ guests: [{ id: 'g_2', name: 'Ada Obi' }] }),
        [checkPath]: () => json({ ...check, channels: [] }),
        [move]: () => {
          throw new TypeError('Response lost');
        },
      },
      [],
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Change guest' }));
    const picker = within(screen.getByRole('dialog', { name: 'Who is this?' }));
    fireEvent.click(await picker.findByRole('radio', { name: 'Ada Obi' }));
    fireEvent.click(picker.getByRole('button', { name: 'This is Ada Obi' }));

    expect((await picker.findByRole('alert')).textContent).toBe(
      'Soirely could not confirm this was saved. Try again. Doing it twice changes nothing.',
    );
    expect(picker.getByRole('radio', { name: 'Ada Obi' })).toHaveProperty('checked', true);
    expect(requests).toContainEqual(
      expect.objectContaining({ line: move, body: { guestId: 'g_2' } }),
    );
  });

  it('shows the read-only explanation and omits the guest’s actions', async () => {
    const requests = onMessages(
      {
        [listPath]: () =>
          json({ waiting: 1, notMatched: 0, conversations: [{ ...row, section: 'needsYou' }] }),
        [guestPath]: () =>
          json({
            ...guest,
            senders: [{ senderId: 'first', channel: 'email', matched: 'byHand', sharedBy: 0 }],
          }),
      },
      { permissions: OWNER_PERMISSIONS.filter((permission) => permission !== 'messages.manage') },
      null,
      '/app/events/ev_1/messages?guest=g_1',
    );

    expect(await screen.findByText('Only someone who can change Messages can send.')).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Your answer' })).toBeNull();
    expect(
      screen.queryByRole('button', { name: /Mark as (done|waiting)|Change guest/u }),
    ).toBeNull();
    expect(requests.some(({ line }) => line === checkPath)).toBe(false);
  });

  it.each(['needsYou', 'done'])('offers Mark as done only in Needs you (%s)', async (section) => {
    openGuest(
      {
        [listPath]: () =>
          json({
            waiting: Number(section === 'needsYou'),
            notMatched: 0,
            conversations: [{ ...row, section }],
          }),
        [checkPath]: () => json({ ...check, channels: [] }),
      },
      [],
    );
    await screen.findByRole('log', { name: guest.name });
    await screen.findByRole('region', { name: section === 'needsYou' ? /^Needs you/u : 'Done' });
    expect(screen.queryByRole('button', { name: 'Mark as done' }) != null).toBe(
      section === 'needsYou',
    );
  });

  it.each([true, false])(
    'rechecks a closed WhatsApp window (template available: %s)',
    async (template) => {
      let closed = false;
      const requests = openGuest(
        {
          [checkPath]: (body) => {
            const { channels } = body as { channels?: string[] };
            if (channels != null) return json({ ...check, channels, toldByEmail: 1 });

            return json({
              ...check,
              channels: ['whatsapp'],
              whatsAppSessionOpen: !closed,
              credits: { used: 2, after: 8 },
              cantBeTold:
                closed && !template
                  ? [
                      {
                        guestId: 'g_1',
                        reasons: [{ channel: 'whatsapp', reason: 'whatsapp_notice_unavailable' }],
                      },
                    ]
                  : [],
            });
          },
          [answerPath]: (body) => {
            if (
              closed &&
              template &&
              !(body as { whatsAppSessionOpen?: boolean }).whatsAppSessionOpen
            ) {
              return json({ id: 'answer', queued: {}, notSent: {}, held: false }, 202);
            }
            closed = true;
            return problem('whatsapp_window_closed', 409);
          },
        },
        ['whatsapp'],
      );

      await screen.findByText('This WhatsApp message uses 2 credits. Credits after sending: 8.');
      fireEvent.change(answerField(), { target: { value: draft } });
      send();

      expect(
        await screen.findByText(/The 24 hours after their last WhatsApp message ran out/u),
      ).toBeTruthy();
      expect(answerField()).toHaveProperty('value', draft);
      expect(stream().queryByText(draft)).toBeNull();
      expect(requests.find(({ line }) => line === answerPath)?.body).toMatchObject({
        message: draft,
        whatsAppSessionOpen: true,
      });

      if (template) {
        expect(await screen.findByText(/Send again to tell them with Soirely/u)).toBeTruthy();
        send();
        await waitFor(() => expect(answerField()).toHaveProperty('value', ''));
        const attempts = requests.filter(({ line }) => line === answerPath);
        expect(attempts).toHaveLength(2);
        expect(attempts[1]?.body).toMatchObject({ message: draft });
        expect(attempts[1]?.body).not.toHaveProperty('whatsAppSessionOpen');
        expect(attempts[1]?.idempotencyKey).toBe(attempts[0]?.idempotencyKey);
      } else {
        expect(await screen.findByText(/WhatsApp message cannot be sent in English/u)).toBeTruthy();
        expect(await screen.findByRole('button', { name: 'Tell them now by email' })).toBeTruthy();
        expect(screen.queryByText(/Send again to tell them with Soirely/u)).toBeNull();
      }
    },
  );

  it.each([
    ['textsWaiting', 'This text waits until 09:00, their time.', 'Waiting until 09:00, their time'],
    ['textsHeld', '1 SMS message will wait for credits.', 'Held: waiting for credits'],
  ])('puts the answer on the page while the notice has %s', async (wait, before, after) => {
    let sent = false;
    const requests = openGuest(
      {
        [guestPath]: () =>
          json({
            ...guest,
            noticeChannels: ['sms'],
            items: sent
              ? [
                  {
                    id: 'answer',
                    type: 'answer',
                    at,
                    text: draft,
                    sentBy: 'Ana Silva',
                    deliveries: [
                      {
                        channel: 'sms',
                        state: 'queued',
                        waitsForMorning: wait === 'textsWaiting',
                        held: wait === 'textsHeld' ? 'credits' : null,
                      },
                    ],
                  },
                ]
              : [],
          }),
        [checkPath]: (body) => {
          const { channels } = body as { channels?: string[] };
          return channels == null
            ? json({ ...check, channels: ['sms'], [wait]: 1 })
            : json({ ...check, channels, toldByEmail: 1 });
        },
        [answerPath]: () => {
          sent = true;
          return json({ id: 'answer', queued: {}, notSent: {}, held: wait === 'textsHeld' }, 202);
        },
      },
      ['sms'],
    );

    const notice = await screen.findByText(before);
    if (wait === 'textsHeld') {
      const panel = within(notice.closest('.mg-answer-wait') as HTMLElement);
      expect(panel.getByRole('link', { name: 'Add credits' })).toBeTruthy();
      expect(await panel.findByText('Or tell them now by:')).toBeTruthy();
      expect(panel.getByRole('button', { name: 'Email' })).toBeTruthy();
    } else {
      expect(notice.matches('.mg-answer-quiet')).toBe(true);
      expect(notice.querySelector('svg')).toBeTruthy();
    }
    fireEvent.change(answerField(), { target: { value: draft } });
    send();
    expect(await stream().findByText(draft)).toBeTruthy();
    expect(stream().getByText('On the guest’s page')).toBeTruthy();
    expect(stream().getByText(after).querySelector('.mg-mark.is-held')).toBeTruthy();
    expect(stream().queryByText(/Sending…/u)).toBeNull();
    expect(requests.find(({ line }) => line === answerPath)?.body).toMatchObject({
      message: draft,
    });
  });

  it.each([
    ['email', 'bouncing', 'Email · Not sent · Address is bouncing'],
    ['email', 'complained', 'Email · Not sent · Reported an earlier email as spam'],
    ['email', 'unsubscribed', 'Email · Not sent · Unsubscribed'],
    ['sms', 'opted_out', 'SMS · Not sent · Texted STOP'],
    ['whatsapp', 'no_whatsapp_consent', 'WhatsApp · Not sent · Has not agreed to WhatsApp'],
    ['whatsapp', 'opted_out', 'WhatsApp · Not sent · Stopped WhatsApp'],
    [
      'whatsapp',
      'whatsapp_notice_unavailable',
      'WhatsApp · Not sent · WhatsApp message unavailable in Portuguese',
    ],
  ])(
    'shows the full delivery line after Send when %s refuses the notice (%s)',
    async (channel, reason, line) => {
      const channels = [channel];
      let sent = false;
      openGuest(
        {
          [guestPath]: () =>
            json({
              ...guest,
              language: 'pt',
              noticeChannels: channels,
              items: sent
                ? [
                    {
                      id: 'answer',
                      type: 'answer',
                      at,
                      text: draft,
                      sentBy: 'Ana Silva',
                      deliveries: [{ channel, state: 'not_sent', reason }],
                    },
                  ]
                : [],
            }),
          [checkPath]: (body) =>
            json(
              (body as { channels?: string[] }).channels == null
                ? {
                    ...check,
                    channels,
                    cantBeTold: [{ guestId: guest.guestId, reasons: [{ channel, reason }] }],
                  }
                : { ...check, channels: [] },
            ),
          [answerPath]: () => {
            sent = true;
            return json({ id: 'answer', queued: {}, notSent: { [channel]: 1 } }, 202);
          },
        },
        channels,
      );

      await screen.findByText(
        'No other channel can tell them now. They see your answer when they next open their page.',
      );
      fireEvent.change(answerField(), { target: { value: draft } });
      send();

      const answer = (await stream().findByText(draft)).closest('li')!;
      expect(within(answer).getByText('On the guest’s page')).toBeTruthy();
      expect(within(answer).getByText(line)).toBeTruthy();
    },
  );

  it.each([
    ['email', 'bouncing', 'Address is bouncing', 'WhatsApp', 'toldByWhatsApp'],
    ['sms', 'opted_out', 'Stopped texts', 'email', 'toldByEmail'],
    ['whatsapp', 'opted_out', 'Stopped WhatsApp', 'email', 'toldByEmail'],
  ])(
    'identifies the %s refusal and offers a channel that can tell the guest',
    async (channel, reason, words, other, tally) => {
      openGuest(
        {
          [checkPath]: (body) => {
            const { channels } = body as { channels?: string[] };
            return channels == null
              ? json({
                  ...check,
                  channels: [channel],
                  cantBeTold: [{ guestId: 'g_1', reasons: [{ channel, reason }] }],
                })
              : json({ ...check, channels, [tally]: 1 });
          },
        },
        [channel],
      );

      expect(await screen.findByText(words)).toBeTruthy();
      const alternative = await screen.findByRole('button', { name: `Tell them now by ${other}` });
      expect(screen.getAllByRole('button', { name: /^Tell them now by/u })).toEqual([alternative]);
    },
  );

  it('offers SMS after an email refusal when WhatsApp would hold the notice', async () => {
    const requests = openGuest(
      {
        [checkPath]: (body) => {
          const { channels } = body as { channels?: string[] };
          if (channels == null) {
            return json({
              ...check,
              channels: ['email'],
              cantBeTold: [
                {
                  guestId: guest.guestId,
                  reasons: [{ channel: 'email', reason: 'unsubscribed' }],
                  smsOff: true,
                },
              ],
            });
          }
          if (channels.includes('whatsapp')) {
            return json({ ...check, channels, whatsAppHeld: 1 });
          }
          return json({
            ...check,
            channels,
            toldByTexts: 1,
            credits: { used: 18, after: 82 },
            rates: 'sms-rates',
          });
        },
        [answerPath]: () => json({ id: 'answer', queued: { sms: 1 }, notSent: {} }, 202),
      },
      ['email'],
    );

    expect(await screen.findByText('Unsubscribed')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Tell them now by SMS' }));
    expect(
      await screen.findByText('This text uses 18 credits. Credits after sending: 82.'),
    ).toBeTruthy();
    fireEvent.change(answerField(), { target: { value: draft } });
    send();
    await waitFor(() =>
      expect(requests.find(({ line }) => line === answerPath)?.body).toMatchObject({
        message: draft,
        channels: ['sms'],
        rates: 'sms-rates',
      }),
    );
  });
});

describe('New message opened by Send reminder (sc-3981)', () => {
  function leftOut(): string {
    return document.querySelector('.mgc-left')?.textContent ?? '';
  }

  async function opened(left: unknown, ids = ['g_kwame', 'g_ada']) {
    onMessages({}, {}, { write: 'chosen', ids, leftOut: left });
    await screen.findByRole('list', { name: 'Chosen guests' });
  }

  it('opens on the chosen guests with Subject and Message blank', async () => {
    await opened({ replied: 0, notInvited: 0 });

    const chips = within(screen.getByRole('list', { name: 'Chosen guests' }));
    expect(chips.getByText('Kwame Mensah')).toBeTruthy();
    expect(chips.getByText('Ada Obi')).toBeTruthy();
    expect((screen.getByRole('textbox', { name: 'Subject' }) as HTMLInputElement).value).toBe('');
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe('');
  });

  it('shows no line with nobody left out, the status region already in the page', async () => {
    await opened({ replied: 0, notInvited: 0 });

    expect(document.querySelector('.mgc-left')?.getAttribute('role')).toBe('status');
    expect(leftOut()).toBe('');
  });

  it.each([
    [{ replied: 1, notInvited: 0 }, '1 guest who has replied was left out.'],
    [{ replied: 3, notInvited: 0 }, '3 guests who have replied were left out.'],
    [{ replied: 0, notInvited: 1 }, '1 guest who was never sent an invitation was left out.'],
    [{ replied: 0, notInvited: 2 }, '2 guests who were never sent an invitation were left out.'],
    [
      { replied: 3, notInvited: 1 },
      '3 guests who have replied were left out. 1 guest who was never sent an invitation was left out.',
    ],
  ])('says who it left out for %o, with Change', async (left, words) => {
    await opened(left);

    await waitFor(() => expect(leftOut()).toBe(`${words}Change`));
    expect(document.querySelector('.mgc-left')?.contains(document.activeElement)).toBe(false);
  });

  it('opens the picker on Change with the chosen guests ticked, and adds back a guest it left out', async () => {
    await opened({ replied: 1, notInvited: 0 }, ['g_kwame']);
    await waitFor(() => expect(leftOut()).toContain('1 guest who has replied was left out.'));

    fireEvent.click(screen.getByRole('button', { name: 'Change' }));

    const ticked = (name: string) =>
      (screen.getByRole('checkbox', { name }) as HTMLInputElement).checked;
    await screen.findByRole('checkbox', { name: 'Ada Obi' });
    expect(ticked('Kwame Mensah')).toBe(true);
    expect(ticked('Ada Obi')).toBe(false);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Ada Obi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    await waitFor(() =>
      expect(
        within(screen.getByRole('list', { name: 'Chosen guests' })).getByText('Ada Obi'),
      ).toBeTruthy(),
    );
    await waitFor(() => expect(leftOut()).toBe(''));
  });

  it('drops the line once To no longer holds the guests it chose', async () => {
    await opened({ replied: 2, notInvited: 0 });
    await waitFor(() => expect(leftOut()).toContain('2 guests who have replied were left out.'));

    fireEvent.click(
      within(screen.getByRole('list', { name: 'Chosen guests' })).getByRole('button', {
        name: 'Remove Ada Obi',
      }),
    );

    await waitFor(() => expect(leftOut()).toBe(''));
  });
});

describe('New message filled by the assistant’s draft (sc-3994)', () => {
  const DRAFTED = {
    who: {
      kind: 'conditions' as const,
      conditions: [{ type: 'notReplied' as const }],
      pick: 'notReplied' as const,
    },
    subject: 'Can you still make it?',
    message: 'greeting, would you let us know?',
  };
  const subject = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Subject' });
  const message = () => screen.getByRole('textbox', { name: 'Message' });
  const focusSubjectAtEnd = () => {
    const field = subject();
    expect(document.activeElement).toBe(field);
    expect(field.readOnly).toBe(false);
    expect([field.selectionStart, field.selectionEnd]).toEqual([
      field.value.length,
      field.value.length,
    ]);
  };

  beforeEach(() => {
    forgetConversations();
  });

  afterEach(() => {
    takeWaiting('ev_1');
  });

  it('opens a draft used from Overview in New message, focus on Subject', async () => {
    waitInMessages('ev_1', DRAFTED);
    onMessages();

    const subject = (await screen.findByRole('textbox', { name: 'Subject' })) as HTMLInputElement;
    await waitFor(() => expect(subject.value).toBe('Can you still make it?'));
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(
      'Greeting, would you let us know?',
    );
    await waitFor(() => expect(document.activeElement).toBe(subject));
    expect(sharedDraftNow('ev_1').waiting).toBeNull();
  });

  it('returns focus to Subject when the assistant fills the empty composer', async () => {
    const requests = onMessages();
    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    await screen.findByRole('textbox', { name: 'Subject' });
    expect(subject().value).toBe('');

    act(() => sharedDraftNow('ev_1').composer?.open(DRAFTED));

    await waitFor(() => expect(subject().value).toBe(DRAFTED.subject));
    expect(message().textContent).toBe('Greeting, would you let us know?');
    expect(sharedDraftNow('ev_1').composer?.held?.who).toEqual(DRAFTED.who);
    focusSubjectAtEnd();
    expect(requests.some(({ line }) => line === 'POST /api/events/ev_1/messages')).toBe(false);
  });

  it('lends the assistant New message’s words, replaces them, and Undo puts them back', async () => {
    const requests = onMessages();
    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    await screen.findByRole('textbox', { name: 'Subject' });
    fireEvent.change(subject(), { target: { value: 'Mine' } });
    writeMessage(message(), 'My words');
    await waitFor(() => expect(sharedDraftNow('ev_1').composer?.held?.subject).toBe('Mine'));

    act(() => sharedDraftNow('ev_1').composer?.replace(DRAFTED));
    await waitFor(() => expect(subject().value).toBe(DRAFTED.subject));
    expect(message().textContent).toBe('Greeting, would you let us know?');
    await waitFor(() => expect(sharedDraftNow('ev_1').composer?.held?.who).toEqual(DRAFTED.who));
    focusSubjectAtEnd();

    act(() => sharedDraftNow('ev_1').composer?.undo());
    await waitFor(() => expect(subject().value).toBe('Mine'));
    expect(message().textContent).toBe('My words');
    expect(sharedDraftNow('ev_1').composer?.held?.who).toEqual({ kind: 'all' });
    focusSubjectAtEnd();
    expect(requests.some(({ line }) => line === 'POST /api/events/ev_1/messages')).toBe(false);
  });

  it('keeps the existing composer and places the caret after the organiser’s subject', async () => {
    const requests = onMessages();
    const newButton = await screen.findByRole('button', { name: 'New' });
    fireEvent.click(newButton);
    await screen.findByRole('textbox', { name: 'Subject' });
    const original = subject();
    fireEvent.change(original, { target: { value: 'Mine' } });
    writeMessage(message(), 'My words');
    original.select();
    newButton.focus();

    act(() => sharedDraftNow('ev_1').composer?.keep());

    expect(subject()).toBe(original);
    expect(original.value).toBe('Mine');
    expect(message().textContent).toBe('My words');
    expect(sharedDraftNow('ev_1').composer?.held?.who).toEqual({ kind: 'all' });
    focusSubjectAtEnd();
    expect(requests.some(({ line }) => line === 'POST /api/events/ev_1/messages')).toBe(false);
  });

  function mockAssistantDraft(): void {
    vi.spyOn(api, 'assistantTools').mockResolvedValue({
      tools: ['propose_message'],
      drafting: {
        on: true,
        includedLeft: 12,
        includedTotal: 100,
        creditsPerDraft: 13,
        creditsLeft: 240,
        backOn: null,
      },
    });
    vi.spyOn(api, 'streamAssistant').mockResolvedValue({
      text: '',
      lookedAt: [],
      references: {},
      interactionId: 'i1',
      toolCall: {
        name: 'propose_message',
        callId: 'c1',
        args: { eventId: 'ev_1', conditions: DRAFTED.who.conditions },
      },
    });
    vi.spyOn(api, 'callAssistantTool').mockResolvedValue({
      parts: [
        {
          eventId: 'ev_1',
          conditions: DRAFTED.who.conditions,
          count: 1,
          subject: DRAFTED.subject,
          message: DRAFTED.message,
        },
      ],
      leftOut: [],
    });
    vi.spyOn(api, 'recordProposalOutcome').mockResolvedValue(undefined);
  }

  async function offerAssistantDraft(): Promise<HTMLButtonElement> {
    fireEvent.click(screen.getByRole('button', { name: 'Assistant' }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Ask about this event' }), {
      target: { value: 'Draft a reminder to those who haven’t replied' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    return screen.findByRole('button', { name: 'Keep mine' });
  }

  it('keeps the follow-up words and focuses the Assistant confirmation', async () => {
    const sent = { ...SENT, state: 'sent', follows: null };
    const { message: _body, deliveries, ...summary } = sent;
    const requests = onMessages({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...summary, deliveries: deliveries.length }] }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: sent }),
      'GET /api/orgs/org_1/assistant': () => json({ on: true, ownerChanges: true }),
    });
    mockAssistantDraft();

    fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Write a follow-up' }), {
      target: { value: 'Gates open at six' },
    });
    const followUp = await screen.findByRole('textbox', { name: 'Message' });
    const keep = await offerAssistantDraft();
    keep.focus();
    fireEvent.click(keep);

    const confirmation = await screen.findByText(
      'Kept yours. The draft is gone, and nothing was sent.',
      { selector: 'span' },
    );
    expect(document.activeElement).toBe(confirmation.closest('[data-said="card"]'));
    expect(message()).toBe(followUp);
    expect(followUp.textContent).toBe('Gates open at six');
    expect(requests.some(({ line }) => line === 'POST /api/events/ev_1/messages')).toBe(false);
  });

  it('focuses the Assistant confirmation when keeping a draft in Preview', async () => {
    const requests = onMessages({
      'GET /api/orgs/org_1/assistant': () => json({ on: true, ownerChanges: true }),
      'GET /api/events/ev_1/messages/preview/g_ada': () => json(ADA_PREVIEW),
    });
    mockAssistantDraft();

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Subject' }), {
      target: { value: 'Mine' },
    });
    writeMessage(message(), 'My words');
    const keep = await offerAssistantDraft();
    await previewOn();
    expect(screen.queryByRole('textbox', { name: 'Subject' })).toBeNull();
    keep.focus();
    fireEvent.click(keep);

    const confirmation = await screen.findByText(
      'Kept yours. The draft is gone, and nothing was sent.',
      { selector: 'span' },
    );
    await waitFor(() => expect(document.activeElement).toBe(confirmation.closest('[data-said]')));

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(subject().value).toBe('Mine');
    expect(message().textContent).toBe('My words');
    expect(sharedDraftNow('ev_1').composer?.held?.who).toEqual({ kind: 'all' });
    expect(requests.some(({ line }) => line === 'POST /api/events/ev_1/messages')).toBe(false);
  });
});

describe('New message’s To row at a desk too narrow for it (sc-162660)', () => {
  const ASSISTANT_ON = {
    'GET /api/orgs/org_1/assistant': () => json({ on: true, ownerChanges: true }),
  };

  it('shows Assistant’s sparkle alone where the row has no room, still named Assistant, the bell kept in the row', async () => {
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(1200);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(420);
    onMessages(ASSISTANT_ON);
    fireEvent.click(await screen.findByRole('button', { name: 'New' }));

    const row = await waitFor(() => {
      const found = document.querySelector<HTMLElement>('.mg-to-row');
      expect(found).not.toBeNull();
      return found!;
    });
    expect(row.querySelector('.mg-to-chip .mg-to-words')?.textContent).toMatch(/^All guests/);

    const assistant = await within(row).findByRole('button', { name: 'Assistant' });
    await waitFor(() => expect(row.classList.contains('is-tight')).toBe(true));
    expect(assistant.classList.contains('ap-button')).toBe(true);
    expect(row.querySelector(':scope > .ap-top')).toBe(assistant.closest('.ap-top'));
  });

  it('keeps Assistant’s word where the row has room', async () => {
    onMessages(ASSISTANT_ON);
    fireEvent.click(await screen.findByRole('button', { name: 'New' }));

    const row = await waitFor(() => {
      const found = document.querySelector<HTMLElement>('.mg-to-row');
      expect(found).not.toBeNull();
      return found!;
    });
    expect(row.querySelector('.mg-to-chip .mg-to-words')?.textContent).toMatch(/^All guests/);

    expect(await within(row).findByRole('button', { name: 'Assistant' })).toBeTruthy();
    expect(row.classList.contains('is-tight')).toBe(false);
  });
});

const toldLine = (who: string, when: string) => {
  const [before, after] = i18next
    .t('eventMessages.who.markedToldLine', { who, when: '\u0000' })
    .split('\u0000')
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`^${before}${when}${after}$`);
};

describe('Who it reached, per person (sc-3966)', () => {
  const line = (guestId: string, name: string, state: string, reason: string | null = null) => ({
    guestId,
    name,
    channel: 'email',
    state,
    held: null,
    reason,
    code: null,
    at: '2026-10-26T15:00:00+00:00',
  });
  const told = { g_tomas: { by: 'Folake Adeyemi', at: '2026-10-26T16:00:00+00:00' } };
  const sentWith = (marked: Record<string, unknown>) => ({
    ...SENT,
    reached: 1 + Object.keys(marked).length,
    deliveries: [
      line('g_ada', 'Ada Obi', 'delivered'),
      line('g_olu', 'Olu Bello', 'bounced'),
      line('g_tomas', 'Tomás Ferreira', 'not_sent', 'no_address'),
    ],
    told: marked,
  });

  async function openWho(answers: Record<string, Answer>, event: Record<string, unknown> = {}) {
    const sent = onMessages(
      {
        'GET /api/events/ev_1/messages': () =>
          json({ messages: [{ ...sentWith({}), message: undefined, deliveries: 3 }] }),
        ...answers,
      },
      event,
    );

    fireEvent.click(
      (await screen.findAllByRole('button', { name: /Dinner starts at seven/ }))[0] as HTMLElement,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Who it reached/ }));
    await screen.findByRole('heading', { name: /^Reached/, level: 2 });

    return sent;
  }

  it('sums each person once and opens on Not reached, each group in its section', async () => {
    await openWho({ 'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith({}) }) });

    expect(screen.getByRole('heading', { name: 'Reached 1 of 3', level: 2 })).toBeTruthy();
    expect(screen.getByText('1 bounced · 1 no email or phone')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Not reached · 2', level: 3 })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Bounced · 1' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'No email or phone · 1' })).toBeTruthy();
    expect(screen.queryByText('Ada Obi')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    expect(screen.getAllByRole('menuitemradio').map((one) => one.textContent)).toEqual([
      'Everyone3',
      'Not reached2',
      'Bounced1',
      'No email or phone1',
      'Reached1',
      'Marked as told0',
    ]);
    fireEvent.click(screen.getByRole('menuitemradio', { name: /^Marked as told/ }));
    expect(screen.getByText(i18next.t('eventMessages.who.nobodyMarked'))).toBeTruthy();
  });

  it('names the failed email channel, keeps addresses off the row, and shows the reach legend', async () => {
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () =>
        json({
          message: {
            ...sentWith({}),
            deliveries: [
              line('g_ada', 'Ada Obi', 'delivered'),
              {
                ...line('g_chidi', 'Chidi Okeke', 'not_sent', 'failed'),
                address: 'chidi@example.test',
              },
              {
                ...line('g_rafael', 'Rafael Costa', 'not_sent', 'provider_blocked'),
                address: 'rafael@example.test',
              },
              { ...line('g_joaquin', 'Joaquín Ruiz', 'not_sent', 'no_address'), lackedPhone: true },
            ],
          },
        }),
    });

    for (const [name, reason] of [
      ['Chidi Okeke', 'We could not send this email'],
      ['Rafael Costa', 'Soirely cannot email this address'],
    ] as const) {
      const row = screen.getByText(name).closest('li') as HTMLElement;

      expect(row.textContent).toContain(`Email · Failed · ${reason}`);
      expect(row.textContent).not.toContain('@example.test');
    }

    const joaquin = screen.getByText('Joaquín Ruiz').closest('li') as HTMLElement;
    expect(within(joaquin).getByText('No email address')).toBeTruthy();
    expect(within(joaquin).getByText('No phone number')).toBeTruthy();
    expect(within(joaquin).getByRole('button', { name: 'Add an email address' })).toBeTruthy();
    expect(within(joaquin).getByRole('button', { name: 'Add a phone number' })).toBeTruthy();
    expect(screen.getByText('Failed', { selector: '.mg-legend-item' }).textContent).toBe(
      '2 Failed',
    );
  });

  it('shows receipt and Seen times in the event zone and omits times from unsuccessful deliveries', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-26T23:30:00Z'));
    try {
      await openWho({
        'GET /api/events/ev_1/messages/m_1': () =>
          json({
            message: {
              ...sentWith({}),
              untold: [{ guestId: 'g_marta', name: 'Marta Silva' }],
              pageSeen: { g_ada: '2026-10-26T23:25:00Z' },
              deliveries: [
                {
                  ...line('g_ada', 'Ada Obi', 'delivered'),
                  at: '2026-10-26T23:21:00Z',
                },
                line('g_kemi', 'Kemi Bello', 'reported_as_spam'),
                line('g_olu', 'Olu Bello', 'bounced'),
                line('g_sophie', 'Sophie Laurent', 'not_sent', 'unsubscribed'),
              ],
            },
          }),
      });
      fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
      fireEvent.click(screen.getByRole('menuitemradio', { name: /^Everyone/ }));

      const text = (name: string) =>
        screen.getByText(name).closest('li')?.querySelector('.mg-person-lines > li')?.textContent;

      expect(text('Ada Obi')).toBe('Email · Delivered · 00:21');
      for (const [name, status, mark] of [
        ['Ada Obi', 'Seen 00:25', 'delivered'],
        ['Marta Silva', 'Not seen yet', 'none'],
      ] as const) {
        const row = within(screen.getByText(name).closest('li')!);
        const page = row.getByText('Their page').closest('li');
        expect(page?.textContent).toBe(`Their page · ${status}`);
        expect(page?.querySelector(`.mg-mark.is-${mark}`)).not.toBeNull();
      }
      expect(text('Kemi Bello')).toMatch(/^Email · Reported as spam · .+16:00$/u);
      expect(text('Olu Bello')).not.toMatch(/\d{2}:\d{2}/u);
      expect(text('Sophie Laurent')).toBe('Email · Not sent · Unsubscribed');
    } finally {
      vi.useRealTimers();
    }
  });

  describe('first-look times on a device in Tokyo', () => {
    const previousTimeZone = process.env.TZ;

    beforeAll(() => {
      process.env.TZ = 'Asia/Tokyo';
    });

    afterAll(() => {
      if (previousTimeZone == null) delete process.env.TZ;
      else process.env.TZ = previousTimeZone;
    });

    it.each([
      ['Europe/Lisbon', '23:50', '00:05'],
      ['America/New_York', '18:50', '19:05'],
      ['Invalid/Zone', '23:50', '00:05'],
      [null, '23:50', '00:05'],
      [undefined, '23:50', '00:05'],
    ])(
      'uses the %s event clock for the same first look in both views (sc-186366)',
      async (timeZone, sentTime, seenTime) => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-11-07T12:00:00Z'));
        expect(new Date().getTimezoneOffset()).toBe(-9 * 60);
        const sentAt = '2026-11-05T23:50:00Z';
        const seenAt = '2026-11-06T00:05:00Z';
        const answers = {
          'GET /api/events/ev_1/messages/m_1': () =>
            json({ message: { ...sentWith({}), sentAt, pageSeen: { g_ada: seenAt } } }),
          'POST /api/events/ev_1/conversations/guest:g_ada/answer/check': () =>
            json({ channels: [], cantBeTold: [] }),
          'GET /api/events/ev_1/conversations/guest%3Ag_ada': () =>
            json({
              key: 'guest:g_ada',
              kind: 'guest',
              guestId: 'g_ada',
              name: 'Ada Obi',
              done: null,
              noticeChannels: [],
              items: [
                {
                  id: SENT.id,
                  type: 'answer',
                  notice: 'message',
                  text: SENT.message,
                  at: sentAt,
                  sentBy: SENT.sentBy,
                  deliveries: [],
                  pageSeenAt: seenAt,
                },
              ],
            }),
        };
        await openWho(answers, { timeZone });
        fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
        fireEvent.click(screen.getByRole('menuitemradio', { name: /^Everyone/ }));
        const recipient = screen.getByText('Ada Obi').closest('li')!;
        expect(within(recipient).getByText('Their page').parentElement?.textContent).toBe(
          `Their page · Seen ${seenTime}`,
        );

        try {
          await act(() => i18next.changeLanguage('fr'));
          expect(within(recipient).getByText('Sa page').parentElement?.textContent).toBe(
            `Sa page · Vu à ${seenTime}`,
          );
        } finally {
          await act(() => i18next.changeLanguage('en'));
        }

        cleanup();
        onMessages(answers, { timeZone }, null, '/app/events/ev_1/messages?guest=g_ada');
        const conversation = within(await screen.findByRole('log', { name: 'Ada Obi' }));
        const note = (await conversation.findByText(SENT.message)).closest('li')!;
        expect(within(note).getByText(`${SENT.sentBy} · ${sentTime}`)).toBeTruthy();
        expect(within(note).getByText(`Seen ${seenTime}`)).toBeTruthy();
        expect(note.previousElementSibling?.textContent).toMatch(/Nov 5/u);
        try {
          await act(() => i18next.changeLanguage('fr'));
          expect(within(note).getByText(`Vu à ${seenTime}`)).toBeTruthy();
          expect(note.previousElementSibling?.textContent).toMatch(/5 nov/u);
        } finally {
          await act(() => i18next.changeLanguage('en'));
        }
      },
    );
  });

  it('says Delivery not confirmed under a text or WhatsApp Sent a day ago, and Waiting until 09:00 under one waiting for their morning', async () => {
    const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
    const by = (
      guestId: string,
      name: string,
      channel: 'sms' | 'whatsapp',
      state: string,
      more: Record<string, unknown>,
    ) => ({ ...line(guestId, name, state), channel, address: '+447700900123', ...more });
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () =>
        json({
          message: {
            ...sentWith({}),
            channels: ['sms', 'whatsapp'],
            deliveries: [
              line('g_ada', 'Ada Obi', 'delivered'),
              by('g_amaka', 'Amaka Eze', 'sms', 'sent', { at: hoursAgo(25) }),
              by('g_ben', 'Ben Okafor', 'sms', 'sent', { at: hoursAgo(1) }),
              by('g_priya', 'Priyanka Nair', 'whatsapp', 'sent', { at: hoursAgo(30) }),
              by('g_rafa', 'Rafael Costa', 'whatsapp', 'queued', {
                at: null,
                waitsForMorning: true,
              }),
              by('g_vale', 'Valentina Restrepo', 'sms', 'queued', {
                at: null,
                waitsForMorning: true,
              }),
            ],
          },
        }),
    });
    const lineOf = (group: string, name: string) =>
      within(screen.getByRole('region', { name: group }))
        .getByText(name)
        .closest('li')
        ?.querySelector('.mg-person-lines > li') as HTMLElement;

    const amaka = lineOf('Not confirmed · 2', 'Amaka Eze');
    expect(amaka.textContent).toBe('SMS · Sent · Delivery not confirmed');
    expect(amaka.querySelector('.mg-mark.is-unconfirmed')).not.toBeNull();
    const priya = lineOf('Not confirmed · 2', 'Priyanka Nair');
    expect(priya.textContent).toBe('WhatsApp · Sent · Delivery not confirmed');
    expect(priya.querySelector('.mg-mark.is-unconfirmed')).not.toBeNull();

    const ben = lineOf('In progress · 3', 'Ben Okafor');
    expect(ben.textContent).not.toContain('Delivery not confirmed');
    expect(ben.querySelector('.mg-mark.is-unconfirmed')).toBeNull();

    const vale = lineOf('In progress · 3', 'Valentina Restrepo');
    expect(vale.textContent).toBe('SMS · Waiting until 09:00, their time');
    expect(vale.querySelector('.mg-mark.is-held svg')).not.toBeNull();
    const rafa = lineOf('In progress · 3', 'Rafael Costa');
    expect(rafa.textContent).toBe('WhatsApp · Waiting until 09:00, their time');
    expect(rafa.querySelector('.mg-mark.is-held svg')).not.toBeNull();
  });

  it('marks a person as told, says so, and shows who and when with Undo', async () => {
    let marked: Record<string, unknown> = {};
    const sent = await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith(marked) }),
      'PUT /api/events/ev_1/messages/m_1/told/g_tomas': () => {
        marked = told;
        return new Response(null, { status: 204 });
      },
    });

    fireEvent.click(
      within(screen.getByText('Tomás Ferreira').closest('li') as HTMLElement).getByRole('button', {
        name: 'Mark as told in person',
      }),
    );

    expect(await screen.findByText('Tomás Ferreira is marked as told.')).toBeTruthy();
    expect(sent.some((one) => one.line === 'PUT /api/events/ev_1/messages/m_1/told/g_tomas')).toBe(
      true,
    );
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Reached 2 of 3', level: 2 })).toBeTruthy(),
    );
    expect(screen.getByRole('heading', { name: 'Not reached · 1', level: 3 })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /^Marked as told/ }));
    const row = screen.getByText('Tomás Ferreira').closest('li') as HTMLElement;
    expect(within(row).getByText(toldLine('Folake Adeyemi', '.+'))).toBeTruthy();
    expect(within(row).getByRole('button', { name: 'Undo' })).toBeTruthy();
  });

  it('reads a mark made today with its time alone, and an earlier one with its day (qa6 #185168)', async () => {
    const today = { by: 'Folake Adeyemi', at: new Date().toISOString() };
    const earlier = { by: 'Ada Obi', at: '2026-10-26T16:00:00+00:00' };
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: sentWith({ g_tomas: today, g_olu: earlier }) }),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /^Marked as told/ }));

    expect(screen.getByText(toldLine('Folake Adeyemi', '\\d{2}:\\d{2}'))).toBeTruthy();
    expect(screen.getByText(toldLine('Ada Obi', '.+'))).toBeTruthy();
    expect(screen.queryByText(toldLine('Ada Obi', '\\d{2}:\\d{2}'))).toBeNull();
  });

  it('leaves a group the Filter shows for Not reached once it drops to zero', async () => {
    let marked: Record<string, unknown> = {};
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith(marked) }),
      'PUT /api/events/ev_1/messages/m_1/told/g_tomas': () => {
        marked = told;
        return new Response(null, { status: 204 });
      },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /^No email or phone/ }));
    expect(screen.getByRole('heading', { name: 'No email or phone · 1', level: 3 })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Mark as told in person' }));

    expect(await screen.findByRole('heading', { name: 'Not reached · 1', level: 3 })).toBeTruthy();
  });

  it('offers nothing to act on with messages.read alone, but every status', async () => {
    signedInTo = membership({ id: 'org_1', name: 'Ìrè Events', permissions: ['messages.read'] });
    await openWho(
      { 'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith({}) }) },
      { permissions: ['messages.read'] },
    );

    expect(screen.getByText('Olu Bello').closest('li')?.textContent).toContain('Bounced');
    expect(screen.queryByRole('button', { name: 'Mark as told in person' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try SMS instead' })).toBeNull();
  });

  const trySmsCheck = (over: Record<string, unknown> = {}) => ({
    people: 1,
    toldByEmail: 0,
    toldByTexts: 1,
    cantBeTold: [],
    cantBeToldByTexts: [],
    textsWaiting: 0,
    textsHeld: 0,
    toldByWhatsApp: 0,
    insteadOfTexts: 0,
    cantBeToldByWhatsApp: [],
    whatsAppWaiting: 0,
    whatsAppHeld: 0,
    peopleWaiting: 0,
    credits: { used: 62, after: 1438 },
    rates: 'sealed',
    smsCredits: 62,
    sms: { parts: 1, unicode: false, characters: 154 },
    ...over,
  });

  it('offers Try SMS instead to whom the API names, shows the text’s cost, and sends nothing before Send by SMS', async () => {
    let texted = false;
    const sent = await openWho({
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: { ...sentWith({}), textable: texted ? [] : ['g_olu'] } }),
      'POST /api/events/ev_1/messages/m_1/try-sms/g_olu/check': () => json(trySmsCheck()),
      'POST /api/events/ev_1/messages/m_1/try-sms/g_olu': () => {
        texted = true;
        return json({ id: 'm_1', queued: { sms: 1 }, notSent: {} }, 202);
      },
    });

    expect(
      within(screen.getByText('Tomás Ferreira').closest('li') as HTMLElement).queryByRole(
        'button',
        { name: 'Try SMS instead' },
      ),
    ).toBeNull();
    const olu = screen.getByText('Olu Bello').closest('li') as HTMLElement;
    fireEvent.click(within(olu).getByRole('button', { name: 'Try SMS instead' }));

    await within(olu).findByText('SMS · 1 part · GSM-7 · 154 characters');
    expect(olu.textContent).toContain('This text uses 62 credits. Credits after sending: 1,438.');
    expect(within(olu).queryByRole('button', { name: 'Mark as told in person' })).toBeNull();
    expect(
      sent.some((one) => one.line === 'POST /api/events/ev_1/messages/m_1/try-sms/g_olu'),
    ).toBe(false);

    fireEvent.click(within(olu).getByRole('button', { name: 'Send by SMS' }));

    expect(await screen.findByText('Sent to Olu Bello.')).toBeTruthy();
    const send = sent.find(
      (one) => one.line === 'POST /api/events/ev_1/messages/m_1/try-sms/g_olu',
    );
    expect(send?.body).toEqual({ rates: 'sealed' });
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Try SMS instead' })).toBeNull(),
    );
  });

  it('closes a stale SMS preview and announces the country on the guest’s row', async () => {
    let closed = false;
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: { ...sentWith({}), textable: closed ? [] : ['g_olu'] } }),
      'POST /api/events/ev_1/messages/m_1/try-sms/g_olu/check': () => json(trySmsCheck()),
      'POST /api/events/ev_1/messages/m_1/try-sms/g_olu': () => {
        closed = true;
        return json(
          {
            type: 'https://soirely.com/errors/conflict',
            title: 'Conflict',
            status: 409,
            reason: 'sms_destination_unavailable',
            country: 'NG',
          },
          409,
        );
      },
    });
    const row = within(screen.getByText('Olu Bello').closest('li') as HTMLElement);
    fireEvent.click(row.getByRole('button', { name: 'Try SMS instead' }));
    fireEvent.click(await row.findByRole('button', { name: 'Send by SMS' }));

    expect(
      (await row.findByText('SMS unavailable (Nigeria)')).closest('[role="alert"]'),
    ).not.toBeNull();
    expect(row.queryByRole('button', { name: 'Send by SMS' })).toBeNull();
    await waitFor(() => expect(row.queryByRole('button', { name: 'Try SMS instead' })).toBeNull());
  });

  it('reads a message sent with no channel ticked as Reached 0 of {m}, each guest On their page only (Decided, 14 Dec)', async () => {
    const pageOnly = (deliveries: unknown[]) => ({
      ...SENT,
      channels: [],
      reached: 0,
      deliveries,
      untold: [
        { guestId: 'g_kwame', name: 'Kwame Mensah' },
        { guestId: 'g_marta', name: 'Marta Silva' },
      ].filter(
        (one) => !deliveries.some((d) => (d as { guestId: string }).guestId === one.guestId),
      ),
      told: {},
      textable: ['g_kwame'],
    });
    let deliveries: unknown[] = [];
    const row = () =>
      screen
        .getAllByRole('button', { name: /Dinner starts at seven/ })[0]
        ?.getAttribute('aria-label') ?? '';
    await openWho({
      'GET /api/events/ev_1/messages': () =>
        json({ messages: [{ ...pageOnly([]), message: undefined, deliveries: 2 }] }),
      'GET /api/events/ev_1/messages/m_1': () => json({ message: pageOnly(deliveries) }),
    });

    expect(screen.getByRole('heading', { name: 'Reached 0 of 2', level: 2 })).toBeTruthy();
    expect(row()).toMatch(/Reached 0 of 2/);
    expect(screen.getByText('2 on their page only')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'On their page only · 2' })).toBeTruthy();
    const kwame = screen.getByText('Kwame Mensah').closest('li') as HTMLElement;
    const marta = screen.getByText('Marta Silva').closest('li') as HTMLElement;
    expect(within(kwame).getByText('On their page only')).toBeTruthy();
    expect(
      within(kwame)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Try SMS instead', 'Mark as told in person']);
    expect(
      within(marta)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Mark as told in person']);
    expect(screen.getByRole('button', { name: 'Resend to the 2 not reached' })).toBeTruthy();

    deliveries = [line('g_kwame', 'Kwame Mensah', 'queued')];
    act(() => hubMessage(realtimeTopic('EventMessages', 'ev_1'))?.({ type: 'delivery' }));

    expect(await screen.findByRole('region', { name: 'In progress · 1' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'On their page only · 1' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Reached 0 of 2', level: 2 })).toBeTruthy();
    expect(row()).toMatch(/Reached 0 of 2/);
  });

  it('keeps Undo on a row marked as told by somebody else while Try SMS was open on it', async () => {
    let marked: Record<string, unknown> = {};
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: { ...sentWith(marked), textable: ['g_olu'] } }),
      'POST /api/events/ev_1/messages/m_1/try-sms/g_olu/check': () => json(trySmsCheck()),
    });
    const olu = () => screen.getByText('Olu Bello').closest('li') as HTMLElement;
    fireEvent.click(within(olu()).getByRole('button', { name: 'Try SMS instead' }));
    await within(olu()).findByRole('button', { name: 'Send by SMS' });

    marked = { g_olu: { by: 'Folake Adeyemi', at: '2026-10-26T16:00:00+00:00' } };
    act(() => hubMessage(realtimeTopic('EventMessages', 'ev_1'))?.({ type: 'told' }));
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.click(await screen.findByRole('menuitemradio', { name: /^Marked as told/ }));

    await waitFor(() => expect(within(olu()).getByRole('button', { name: 'Undo' })).toBeTruthy());
    expect(within(olu()).queryByRole('button', { name: 'Send by SMS' })).toBeNull();
  });

  it('says a text waits for the morning, or for credits with its way past, and Cancel sends nothing', async () => {
    const sent = await openWho({
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: { ...sentWith({}), textable: ['g_olu'] } }),
      'POST /api/events/ev_1/messages/m_1/try-sms/g_olu/check': () =>
        json(
          trySmsCheck({
            textsWaiting: 1,
            textsHeld: 1,
            credits: { used: 0, after: 0 },
          }),
        ),
    });
    const olu = screen.getByText('Olu Bello').closest('li') as HTMLElement;
    fireEvent.click(within(olu).getByRole('button', { name: 'Try SMS instead' }));

    expect(
      await within(olu).findByText(/^This text waits until \d\d:00, their time\.$/),
    ).toBeTruthy();
    expect(within(olu).getByText('1 SMS message will wait for credits.')).toBeTruthy();
    expect(within(olu).getByText('This text uses 62 credits.')).toBeTruthy();
    expect(olu.textContent).not.toContain('Credits after sending');

    fireEvent.click(within(olu).getByRole('button', { name: 'Cancel' }));
    expect(within(olu).getByRole('button', { name: 'Try SMS instead' })).toBeTruthy();
    expect(
      sent.some((one) => one.line === 'POST /api/events/ev_1/messages/m_1/try-sms/g_olu'),
    ).toBe(false);
  });

  it('moves focus to Try again when the text’s cost does not load, and Try again asks once more', async () => {
    let asked = 0;
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: { ...sentWith({}), textable: ['g_olu'] } }),
      'POST /api/events/ev_1/messages/m_1/try-sms/g_olu/check': () =>
        (asked += 1) === 1 ? json({}, 500) : json(trySmsCheck({})),
    });
    const olu = screen.getByText('Olu Bello').closest('li') as HTMLElement;
    fireEvent.click(within(olu).getByRole('button', { name: 'Try SMS instead' }));

    const again = await within(olu).findByRole('button', { name: 'Try again' });
    await waitFor(() => expect(document.activeElement).toBe(again));

    fireEvent.click(again);
    const send = await within(olu).findByRole('button', { name: 'Send by SMS' });
    await waitFor(() => expect(document.activeElement).toBe(send));
    expect(asked).toBe(2);
  });

  const OLU = {
    id: 'g_olu',
    fullName: 'Olu Bello',
    email: 'olu@gmial.com',
    mobile: null,
    reply: 'noReply',
    invitation: null,
    companions: [{ id: 'c_1', fullName: 'Kemi Bello', state: 'coming', coming: true }],
    added: { at: '2026-10-01T10:00:00+00:00', by: null },
  };
  const withAddress = (updated: Record<string, string[]> = {}) => ({
    ...sentWith({}),
    deliveries: sentWith({}).deliveries.map((one) =>
      one.guestId === 'g_olu' ? { ...one, address: 'olu@gmial.com' } : { ...one, address: null },
    ),
    updated,
  });

  it('fixes a bounced email in the row, then reads Updated · not sent yet after Not now', async () => {
    let updated: Record<string, string[]> = {};
    const sent = await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: withAddress(updated) }),
      'GET /api/events/ev_1/guests/g_olu': () => json({ guest: OLU }),
      'PUT /api/events/ev_1/guests/g_olu': () => {
        updated = { g_olu: ['emailChanged'] };
        return json({ guest: { ...OLU, email: 'olu@gmail.com' } });
      },
    });
    const olu = screen.getByText('Olu Bello').closest('li') as HTMLElement;
    fireEvent.click(within(olu).getByRole('button', { name: 'Fix email address' }));

    const field = within(olu).getByRole('textbox', { name: 'Email address' }) as HTMLInputElement;
    expect(field.value).toBe('olu@gmial.com');
    expect(olu.textContent).toContain('Was olu@gmial.com, which bounced.');
    fireEvent.change(field, { target: { value: 'olu@gmail.com' } });
    fireEvent.click(within(olu).getByRole('button', { name: 'Save' }));

    const again = await within(olu).findByRole('button', { name: 'Send to Olu Bello again' });
    const put = sent.find((one) => one.line === 'PUT /api/events/ev_1/guests/g_olu');
    expect(put?.body).toEqual({
      fullName: 'Olu Bello',
      email: 'olu@gmail.com',
      mobile: null,
      companions: [{ id: 'c_1', fullName: 'Kemi Bello' }],
      allowDuplicate: true,
    });
    expect(put?.ifMatch).toBe('"1"');
    await waitFor(() => expect(document.activeElement).toBe(again));
    expect(sent.some((one) => one.line.includes('/resend'))).toBe(false);

    fireEvent.click(within(olu).getByRole('button', { name: 'Not now' }));
    expect(within(olu).queryByRole('button', { name: 'Send to Olu Bello again' })).toBeNull();
    expect(olu.textContent).toContain('Updated · not sent yet');
    expect(olu.textContent).toContain(
      'Their email address has changed since. Nothing has been sent to it yet.',
    );
    expect(within(olu).getByText('Email · Bounced')).toBeTruthy();
    expect(within(olu).queryByRole('button', { name: 'Fix email address' })).toBeNull();
    expect(within(olu).getByRole('button', { name: 'Mark as told in person' })).toBeTruthy();
  });

  it('sends to a fixed guest again by email alone, keeping the Filter', async () => {
    const sent = await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: withAddress() }),
      'GET /api/events/ev_1/guests/g_olu': () => json({ guest: OLU }),
      'PUT /api/events/ev_1/guests/g_olu': () => json({ guest: OLU }),
      'POST /api/events/ev_1/messages/m_1/resend/check': () =>
        json({ ...trySmsCheck({ credits: null, rates: 'sealed' }), leftOutInProgress: 0 }),
      'POST /api/events/ev_1/messages/m_1/resend': () =>
        json({ id: 'm_1', queued: { email: 1 }, notSent: {} }, 202),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /^Bounced/ }));
    const olu = screen.getByText('Olu Bello').closest('li') as HTMLElement;
    fireEvent.click(within(olu).getByRole('button', { name: 'Fix email address' }));
    fireEvent.change(within(olu).getByRole('textbox', { name: 'Email address' }), {
      target: { value: 'olu@gmail.com' },
    });
    fireEvent.click(within(olu).getByRole('button', { name: 'Save' }));
    fireEvent.click(await within(olu).findByRole('button', { name: 'Send to Olu Bello again' }));

    expect(await screen.findByText('Sent to Olu Bello.')).toBeTruthy();
    const resend = sent.find((one) => one.line === 'POST /api/events/ev_1/messages/m_1/resend');
    expect(resend?.body).toEqual({ channels: ['email'], guestId: 'g_olu', rates: 'sealed' });
    expect(screen.getByRole('heading', { name: 'Bounced · 1', level: 3 })).toBeTruthy();
  });

  it('sends nothing and says Not sent when the fixed address reaches nobody', async () => {
    const sent = await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: withAddress() }),
      'GET /api/events/ev_1/guests/g_olu': () => json({ guest: OLU }),
      'PUT /api/events/ev_1/guests/g_olu': () => json({ guest: OLU }),
      'POST /api/events/ev_1/messages/m_1/resend/check': () =>
        json({
          ...trySmsCheck({ people: 0, toldByEmail: 0, credits: null, rates: 'sealed' }),
          leftOutInProgress: 0,
        }),
      'POST /api/events/ev_1/messages/m_1/resend': () =>
        json({ id: 'm_1', queued: { email: 0 }, notSent: {} }, 202),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /^Bounced/ }));
    const olu = screen.getByText('Olu Bello').closest('li') as HTMLElement;
    fireEvent.click(within(olu).getByRole('button', { name: 'Fix email address' }));
    fireEvent.change(within(olu).getByRole('textbox', { name: 'Email address' }), {
      target: { value: 'olu@gmail.com' },
    });
    fireEvent.click(within(olu).getByRole('button', { name: 'Save' }));
    fireEvent.click(await within(olu).findByRole('button', { name: 'Send to Olu Bello again' }));

    expect(
      await within(olu).findByText('Not sent. Olu Bello is still not reached. Try again.'),
    ).toBeTruthy();
    expect(screen.queryByText('Sent to Olu Bello.')).toBeNull();
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/messages/m_1/resend')).toBe(
      false,
    );
  });

  it('says why and offers Fix email address again when Soirely cannot email the fixed address', async () => {
    let updated: Record<string, string[]> = {};
    const sent = await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: withAddress(updated) }),
      'GET /api/events/ev_1/guests/g_olu': () => json({ guest: OLU }),
      'PUT /api/events/ev_1/guests/g_olu': () => {
        updated = { g_olu: ['emailChanged'] };
        return json({ guest: { ...OLU, email: 'olu@gmail.com' } });
      },
      'POST /api/events/ev_1/messages/m_1/resend/check': () =>
        json({
          ...trySmsCheck({
            people: 0,
            toldByEmail: 0,
            credits: null,
            rates: 'sealed',
            cantBeTold: [
              {
                guestId: 'g_olu',
                name: 'Olu Bello',
                reason: 'unsubscribed',
                reasons: [{ channel: 'email', reason: 'unsubscribed' }],
                smsOff: false,
              },
            ],
          }),
          leftOutInProgress: 0,
        }),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /^Bounced/ }));
    const olu = screen.getByText('Olu Bello').closest('li') as HTMLElement;
    fireEvent.click(within(olu).getByRole('button', { name: 'Fix email address' }));
    fireEvent.change(within(olu).getByRole('textbox', { name: 'Email address' }), {
      target: { value: 'olu@gmail.com' },
    });
    fireEvent.click(within(olu).getByRole('button', { name: 'Save' }));
    fireEvent.click(await within(olu).findByRole('button', { name: 'Send to Olu Bello again' }));

    expect(
      await within(olu).findByText("Not sent. Soirely can't email olu@gmail.com. Unsubscribed."),
    ).toBeTruthy();
    expect(within(olu).queryByText(/Try again/)).toBeNull();
    expect(within(olu).queryByRole('button', { name: 'Send to Olu Bello again' })).toBeNull();
    const fix = within(olu).getByRole('button', { name: 'Fix email address' });
    await waitFor(() => expect(document.activeElement).toBe(fix));
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/messages/m_1/resend')).toBe(
      false,
    );

    fireEvent.click(fix);
    expect(within(olu).queryByText(/Soirely can't email/)).toBeNull();
    fireEvent.click(within(olu).getByRole('button', { name: 'Cancel' }));

    expect(
      within(olu).getByText("Not sent. Soirely can't email olu@gmail.com. Unsubscribed."),
    ).toBeTruthy();
    const again = within(olu).getByRole('button', { name: 'Fix email address' });
    await waitFor(() => expect(document.activeElement).toBe(again));
  });

  it('drops the refusal, Fix email address and Updated · not sent yet once the person is marked as told', async () => {
    let updated: Record<string, string[]> = {};
    let marked: Record<string, unknown> = {};
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: { ...withAddress(updated), told: marked } }),
      'GET /api/events/ev_1/guests/g_olu': () => json({ guest: OLU }),
      'PUT /api/events/ev_1/guests/g_olu': () => {
        updated = { g_olu: ['emailChanged'] };
        return json({ guest: { ...OLU, email: 'olu@gmail.com' } });
      },
      'POST /api/events/ev_1/messages/m_1/resend/check': () =>
        json({
          ...trySmsCheck({
            people: 0,
            toldByEmail: 0,
            credits: null,
            rates: 'sealed',
            cantBeTold: [
              {
                guestId: 'g_olu',
                name: 'Olu Bello',
                reason: 'unsubscribed',
                reasons: [{ channel: 'email', reason: 'unsubscribed' }],
                smsOff: false,
              },
            ],
          }),
          leftOutInProgress: 0,
        }),
      'PUT /api/events/ev_1/messages/m_1/told/g_olu': () => {
        marked = { g_olu: { by: 'Ada Obi', at: '2026-11-05T09:20:00+00:00' } };
        return new Response(null, { status: 204 });
      },
    });

    let olu = screen.getByText('Olu Bello').closest('li') as HTMLElement;
    fireEvent.click(within(olu).getByRole('button', { name: 'Fix email address' }));
    fireEvent.change(within(olu).getByRole('textbox', { name: 'Email address' }), {
      target: { value: 'olu@gmail.com' },
    });
    fireEvent.click(within(olu).getByRole('button', { name: 'Save' }));
    fireEvent.click(await within(olu).findByRole('button', { name: 'Send to Olu Bello again' }));
    await within(olu).findByText("Not sent. Soirely can't email olu@gmail.com. Unsubscribed.");
    fireEvent.click(within(olu).getByRole('button', { name: 'Mark as told in person' }));
    expect(await screen.findByText('Olu Bello is marked as told.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /^Marked as told/ }));
    olu = (await screen.findByText(/Marked as told by Ada Obi/)).closest(
      'li.mg-person',
    ) as HTMLElement;
    expect(olu.textContent).not.toContain("Soirely can't email");
    expect(olu.textContent).not.toContain('Updated · not sent yet');
    expect(within(olu).queryByRole('button', { name: 'Fix email address' })).toBeNull();
    expect(within(olu).getByRole('button', { name: 'Undo' })).toBeTruthy();
  });

  it('drops Send to {name} again once the row is read again as marked as told, and keeps Undo', async () => {
    let told: Record<string, { by: string; at: string }> = {};
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: { ...withAddress(), told } }),
      'GET /api/events/ev_1/guests/g_olu': () => json({ guest: OLU }),
      'PUT /api/events/ev_1/guests/g_olu': () => {
        told = { g_olu: { by: 'Ada Obi', at: '2026-11-05T09:20:00+00:00' } };
        return json({ guest: { ...OLU, email: 'olu@gmail.com' } });
      },
    });
    let olu = screen.getByText('Olu Bello').closest('li') as HTMLElement;
    fireEvent.click(within(olu).getByRole('button', { name: 'Fix email address' }));
    fireEvent.change(within(olu).getByRole('textbox', { name: 'Email address' }), {
      target: { value: 'olu@gmail.com' },
    });
    fireEvent.click(within(olu).getByRole('button', { name: 'Save' }));

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.click(await screen.findByRole('menuitemradio', { name: /^Marked as told/ }));
    olu = (await screen.findByText(/Marked as told by Ada Obi/)).closest(
      'li.mg-person',
    ) as HTMLElement;
    expect(within(olu).queryByRole('button', { name: 'Send to Olu Bello again' })).toBeNull();
    expect(within(olu).getByRole('button', { name: 'Undo' })).toBeTruthy();
  });

  it('reads no Updated · not sent yet on a told row whose address has changed', async () => {
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () =>
        json({
          message: {
            ...withAddress({ g_olu: ['emailChanged'] }),
            told: { g_olu: { by: 'Ada Obi', at: '2026-11-05T09:20:00+00:00' } },
          },
        }),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /^Marked as told/ }));
    const olu = screen.getByText('Olu Bello').closest('li') as HTMLElement;
    expect(olu.textContent).toContain('Marked as told by Ada Obi');
    expect(olu.textContent).not.toContain('Updated · not sent yet');
    expect(within(olu).queryByRole('button', { name: 'Fix email address' })).toBeNull();
  });

  it('refuses Resend at once while messages are stopped, with the notice above it and no check (sc-156159)', async () => {
    signedInTo = membership({
      id: 'org_1',
      name: 'Ìrè Events',
      messagesStoppedAt: '2030-11-05T08:20:00+00:00',
    });
    const sent = await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith({}) }),
    });

    expect(screen.getByRole('note').textContent).toContain('Messages are stopped');
    fireEvent.click(screen.getByRole('button', { name: 'Resend to the 2 not reached' }));

    const refusal = (await screen.findByText(STOP_LEAD)).closest('p') as HTMLElement;
    await waitFor(() => expect(document.activeElement).toBe(refusal));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(sent.some((one) => one.line.includes('/resend'))).toBe(false);
  });

  it('shows the refusal back at Resend when Soirely refuses the check’s Send (sc-156159)', async () => {
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith({}) }),
      'POST /api/events/ev_1/messages/m_1/resend/check': () => json(resendCheck()),
      'POST /api/events/ev_1/messages/m_1/resend': stoppedProblem,
    });

    expect(screen.queryByRole('note')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Resend to the 2 not reached' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send to 2 people',
      }),
    );

    const refusal = (await screen.findByText(STOP_LEAD)).closest('p') as HTMLElement;
    await waitFor(() => expect(document.activeElement).toBe(refusal));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Resend to the 2 not reached' })).toBeTruthy();
    expect(screen.getByRole('note').textContent).toContain('Messages are stopped');
    expect(screen.queryByText(/Try again/)).toBeNull();
  });

  it('says in the row why Send to {name} again was refused while messages are stopped (sc-156159)', async () => {
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: withAddress() }),
      'GET /api/events/ev_1/guests/g_olu': () => json({ guest: OLU }),
      'PUT /api/events/ev_1/guests/g_olu': () => json({ guest: OLU }),
      'POST /api/events/ev_1/messages/m_1/resend/check': () =>
        json(resendCheck({ people: 1, toldByEmail: 1 })),
      'POST /api/events/ev_1/messages/m_1/resend': stoppedProblem,
    });

    const olu = screen.getByText('Olu Bello').closest('li') as HTMLElement;
    fireEvent.click(within(olu).getByRole('button', { name: 'Fix email address' }));
    fireEvent.change(within(olu).getByRole('textbox', { name: 'Email address' }), {
      target: { value: 'olu@gmail.com' },
    });
    fireEvent.click(within(olu).getByRole('button', { name: 'Save' }));
    fireEvent.click(await within(olu).findByRole('button', { name: 'Send to Olu Bello again' }));

    const refusal = (await within(olu).findByText(STOP_LEAD)).closest('p') as HTMLElement;
    await waitFor(() => expect(document.activeElement).toBe(refusal));
    expect(within(olu).queryByText(/Try again/)).toBeNull();
  });

  it('clears the stopped refusal from the row once the person is marked as told (sc-156159)', async () => {
    let marked: Record<string, unknown> = {};
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: { ...withAddress(), told: marked } }),
      'GET /api/events/ev_1/guests/g_olu': () => json({ guest: OLU }),
      'PUT /api/events/ev_1/guests/g_olu': () => json({ guest: OLU }),
      'POST /api/events/ev_1/messages/m_1/resend/check': () =>
        json(resendCheck({ people: 1, toldByEmail: 1 })),
      'POST /api/events/ev_1/messages/m_1/resend': stoppedProblem,
      'PUT /api/events/ev_1/messages/m_1/told/g_olu': () => {
        marked = { g_olu: { by: 'Ada Obi', at: '2026-11-05T09:20:00+00:00' } };
        return new Response(null, { status: 204 });
      },
    });

    const olu = screen.getByText('Olu Bello').closest('li') as HTMLElement;
    fireEvent.click(within(olu).getByRole('button', { name: 'Fix email address' }));
    fireEvent.change(within(olu).getByRole('textbox', { name: 'Email address' }), {
      target: { value: 'olu@gmail.com' },
    });
    fireEvent.click(within(olu).getByRole('button', { name: 'Save' }));
    fireEvent.click(await within(olu).findByRole('button', { name: 'Send to Olu Bello again' }));
    await within(olu).findByText(STOP_LEAD);
    fireEvent.click(within(olu).getByRole('button', { name: 'Not now' }));
    fireEvent.click(within(olu).getByRole('button', { name: 'Mark as told in person' }));

    expect(await screen.findByText('Olu Bello is marked as told.')).toBeTruthy();
    expect(screen.queryByText(STOP_LEAD)).toBeNull();
  });

  it('says in the row why Send by SMS was refused while messages are stopped (sc-156159)', async () => {
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: { ...sentWith({}), textable: ['g_olu'] } }),
      'POST /api/events/ev_1/messages/m_1/try-sms/g_olu/check': () => json(trySmsCheck()),
      'POST /api/events/ev_1/messages/m_1/try-sms/g_olu': stoppedProblem,
    });

    const olu = screen.getByText('Olu Bello').closest('li') as HTMLElement;
    fireEvent.click(within(olu).getByRole('button', { name: 'Try SMS instead' }));
    fireEvent.click(await within(olu).findByRole('button', { name: 'Send by SMS' }));

    const refusal = (await within(olu).findByText(STOP_LEAD)).closest('p') as HTMLElement;
    await waitFor(() => expect(document.activeElement).toBe(refusal));
    expect(within(olu).queryByText(/Try again/)).toBeNull();
    expect(screen.getByRole('note').textContent).toContain('Messages are stopped');
  });

  it('refuses an address that does not parse, and adds a phone number', async () => {
    const sent = await openWho({
      'GET /api/events/ev_1/messages/m_1': () =>
        json({
          message: {
            ...withAddress(),
            deliveries: [
              ...withAddress().deliveries,
              { ...line('g_tomas', 'Tomás Ferreira', 'not_sent', 'no_address'), channel: 'sms' },
            ],
          },
        }),
      'GET /api/events/ev_1/guests/g_tomas': () =>
        json({
          guest: { ...OLU, id: 'g_tomas', fullName: 'Tomás Ferreira', email: null, companions: [] },
        }),
      'PUT /api/events/ev_1/guests/g_tomas': () => json({ guest: OLU }),
    });
    const tomas = screen.getByText('Tomás Ferreira').closest('li') as HTMLElement;
    expect(within(tomas).getByRole('button', { name: 'Add an email address' })).toBeTruthy();
    fireEvent.click(within(tomas).getByRole('button', { name: 'Add a phone number' }));

    const phone = within(tomas).getByRole('textbox', { name: 'Mobile number' });
    fireEvent.change(phone, { target: { value: '0803' } });
    fireEvent.click(within(tomas).getByRole('button', { name: 'Save' }));
    expect(
      await within(tomas).findByText(
        'That does not look like a phone number. Start with + and the country code.',
      ),
    ).toBeTruthy();
    expect(sent.some((one) => one.line === 'PUT /api/events/ev_1/guests/g_tomas')).toBe(false);

    fireEvent.change(phone, { target: { value: '+234 803 555 0142' } });
    fireEvent.click(within(tomas).getByRole('button', { name: 'Save' }));
    await within(tomas).findByRole('button', { name: 'Send to Tomás Ferreira again' });
    expect(
      (
        sent.find((one) => one.line === 'PUT /api/events/ev_1/guests/g_tomas')?.body as {
          mobile: unknown;
        }
      ).mobile,
    ).toEqual({ countryCode: 'NG', number: '0803 555 0142' });
  });

  it('gives a member with guests.manage but not messages.manage the fixes and Updated, with no Send again', async () => {
    let updated: Record<string, string[]> = {};
    signedInTo = membership({
      id: 'org_1',
      name: 'Ìrè Events',
      permissions: ['messages.read', 'guests.manage'],
    });
    await openWho(
      {
        'GET /api/events/ev_1/messages/m_1': () => json({ message: withAddress(updated) }),
        'GET /api/events/ev_1/guests/g_olu': () => json({ guest: OLU }),
        'PUT /api/events/ev_1/guests/g_olu': () => {
          updated = { g_olu: ['emailChanged'] };
          return json({ guest: OLU });
        },
      },
      { permissions: ['messages.read', 'guests.manage'] },
    );
    const olu = screen.getByText('Olu Bello').closest('li') as HTMLElement;
    expect(within(olu).queryByRole('button', { name: 'Mark as told in person' })).toBeNull();
    fireEvent.click(within(olu).getByRole('button', { name: 'Fix email address' }));
    fireEvent.change(within(olu).getByRole('textbox', { name: 'Email address' }), {
      target: { value: 'olu@gmail.com' },
    });
    fireEvent.click(within(olu).getByRole('button', { name: 'Save' }));

    await within(olu).findByText('Updated · not sent yet');
    expect(within(olu).queryByRole('button', { name: /again/ })).toBeNull();
    expect(within(olu).queryByRole('button', { name: 'Not now' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Resend/ })).toBeNull();
  });

  const resendCheck = (over: Record<string, unknown> = {}) => ({
    ...trySmsCheck({ people: 2, toldByEmail: 2, toldByTexts: 0, credits: null }),
    of: 2,
    leftOutInProgress: 0,
    leftOutHeld: 0,
    notConfirmed: 0,
    ...over,
  });

  it('opens Resend to the not reached’s check in the conversation, says who may already have it, and sends', async () => {
    let checks = 0;
    const sent = await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith({}) }),
      'POST /api/events/ev_1/messages/m_1/resend/check': () =>
        json(resendCheck({ notConfirmed: (checks += 1) === 1 ? 1 : 2 })),
      'POST /api/events/ev_1/messages/m_1/resend': () =>
        json({ id: 'm_1', queued: { email: 2 }, notSent: {} }, 202),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Resend to the 2 not reached' }));

    const check = await screen.findByRole('alertdialog');
    expect(within(check).getByText('Sending to 2 people cannot be undone.')).toBeTruthy();
    expect(
      within(check).getByText('The message is already on their page. Soirely tells them again by:'),
    ).toBeTruthy();
    expect(
      within(check).getByText(
        'Includes one guest whose delivery was not confirmed. They may already have this message.',
      ),
    ).toBeTruthy();
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/messages/m_1/resend')).toBe(
      false,
    );

    fireEvent.click(within(check).getByRole('button', { name: 'Send to 2 people' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(
      sent.find((one) => one.line === 'POST /api/events/ev_1/messages/m_1/resend')?.body,
    ).toEqual({ channels: ['email'], guestId: null, rates: 'sealed' });
  });

  it('keeps the resend check last in the part of the conversation that scrolls, with its heading focused (sc-207881)', async () => {
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith({}) }),
      'POST /api/events/ev_1/messages/m_1/resend/check': () => json(resendCheck()),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Resend to the 2 not reached' }));
    const check = await screen.findByRole('alertdialog');
    const stream = screen.getByRole('log');

    expect(stream.classList.contains('mg-stream')).toBe(true);
    expect(stream.lastElementChild?.contains(check)).toBe(true);
    expect([...stream.querySelectorAll('[data-newest]')].at(-1)?.contains(check)).toBe(true);
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(check).getByText('Sending to 2 people cannot be undone.'),
      ),
    );
    expect(screen.queryByRole('textbox', { name: 'Write a follow-up' })).toBeNull();
  });

  it('shows no Not confirmed line when nobody is, and Change it goes back to Who it reached', async () => {
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith({}) }),
      'POST /api/events/ev_1/messages/m_1/resend/check': () => json(resendCheck()),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Resend to the 2 not reached' }));
    const check = await screen.findByRole('alertdialog');
    expect(check.textContent).not.toContain('not confirmed');

    fireEvent.click(within(check).getByRole('button', { name: 'Change it' }));
    expect(await screen.findByRole('button', { name: 'Resend to the 2 not reached' })).toBeTruthy();
  });

  it('offers a resend short of credits the role’s way to more credits and no Send without', async () => {
    const sent = await openWho({
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: { ...sentWith({}), channels: ['email', 'sms'] } }),
      'POST /api/events/ev_1/messages/m_1/resend/check': () =>
        json(resendCheck({ textsHeld: 2, credits: { used: 0, after: 0 } })),
      'POST /api/events/ev_1/messages/m_1/resend': () =>
        json({ id: 'm_1', queued: { email: 2 }, notSent: {} }, 202),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Resend to the 2 not reached' }));
    const check = await screen.findByRole('alertdialog');
    await within(check).findByText('2 SMS messages will wait for credits.');

    const read = check.textContent ?? '';
    expect(read.indexOf('will wait for credits')).toBeLessThan(read.indexOf('Add credits'));
    expect(read.indexOf('Add credits')).toBeLessThan(read.indexOf('Send to 2 people'));
    expect(within(check).getByRole('link', { name: 'Add credits' })).toBeTruthy();
    expect(within(check).queryByRole('button', { name: /^Send (without|by email)/ })).toBeNull();

    fireEvent.click(within(check).getByRole('button', { name: 'Send to 2 people' }));
    await waitFor(() =>
      expect(
        sent.find((one) => one.line === 'POST /api/events/ev_1/messages/m_1/resend')?.body,
      ).toMatchObject({ channels: ['email', 'sms'] }),
    );
  });

  it('offers a member without billing.manage Ask an owner on a resend short of credits, and no Add credits', async () => {
    signedInTo = membership({
      id: 'org_1',
      name: 'Ìrè Events',
      permissions: ['messages.read', 'messages.manage', 'guests.read', 'guests.manage'],
    });
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: { ...sentWith({}), channels: ['email', 'sms'] } }),
      'POST /api/events/ev_1/messages/m_1/resend/check': () =>
        json(resendCheck({ textsHeld: 2, credits: { used: 0, after: 0 } })),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Resend to the 2 not reached' }));
    const check = await screen.findByRole('alertdialog');
    await within(check).findByText('2 SMS messages will wait for credits.');

    expect(within(check).getByRole('button', { name: 'Ask an owner' })).toBeTruthy();
    expect(within(check).queryByRole('link', { name: 'Add credits' })).toBeNull();
    expect(within(check).queryByRole('button', { name: /^Send (without|by email)/ })).toBeNull();
  });

  it('counts a resend short of credits again when SMS is unticked, sending nothing and keeping focus on the tick', async () => {
    const sent = await openWho({
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: { ...sentWith({}), channels: ['email', 'sms'] } }),
      'POST /api/events/ev_1/messages/m_1/resend/check': (body) =>
        json(
          (body as { channels: string[] }).channels.includes('sms')
            ? resendCheck({ textsHeld: 2, credits: { used: 0, after: 0 } })
            : resendCheck(),
        ),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Resend to the 2 not reached' }));
    const check = await screen.findByRole('alertdialog');
    await within(check).findByText('2 SMS messages will wait for credits.');

    const sms = within(check).getByRole('checkbox', { name: /SMS/ });
    sms.focus();
    fireEvent.click(sms);

    await waitFor(() =>
      expect(
        within(check).getByRole('button', { name: 'Send to 2 people' }).getAttribute('aria-busy'),
      ).toBe('false'),
    );
    expect(within(check).queryByText('2 SMS messages will wait for credits.')).toBeNull();
    expect(within(check).queryByRole('link', { name: 'Add credits' })).toBeNull();
    expect(document.activeElement).toBe(within(check).getByRole('checkbox', { name: /SMS/ }));
    const checks = sent.filter(
      (one) => one.line === 'POST /api/events/ev_1/messages/m_1/resend/check',
    );
    expect(checks.at(-1)?.body).toMatchObject({ channels: ['email'] });
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/messages/m_1/resend')).toBe(
      false,
    );
  });

  it('takes focus to the check’s sentence when a recount fails and the ticks go with it', async () => {
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: { ...sentWith({}), channels: ['email', 'sms'] } }),
      'POST /api/events/ev_1/messages/m_1/resend/check': (body) =>
        (body as { channels: string[] }).channels.includes('sms')
          ? json(resendCheck())
          : json({ type: 'about:blank', title: 'Oops', status: 500 }, 500),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Resend to the 2 not reached' }));
    const check = await screen.findByRole('alertdialog');
    const sms = await within(check).findByRole('checkbox', { name: /SMS/ });
    sms.focus();
    fireEvent.click(sms);

    const sentence = await within(check).findByText('Not sent. Try again in a moment.');
    expect(within(check).queryByRole('checkbox', { name: /SMS/ })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(sentence));
  });

  it('says who the resend check leaves out, in progress and held, above the Not confirmed line', async () => {
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith({}) }),
      'POST /api/events/ev_1/messages/m_1/resend/check': () =>
        json(resendCheck({ leftOutInProgress: 1, leftOutHeld: 3, notConfirmed: 1 })),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Resend to the 2 not reached' }));
    const check = await screen.findByRole('alertdialog');
    const text = check.textContent ?? '';
    const inProgress = 'Leaves out one guest whose delivery is still in progress.';
    const held = 'Leaves out 3 guests whose delivery is held for credits.';

    expect(within(check).getByText(inProgress)).toBeTruthy();
    expect(within(check).getByText(held)).toBeTruthy();
    expect(text.indexOf(inProgress)).toBeLessThan(text.indexOf(held));
    expect(text.indexOf(held)).toBeLessThan(text.indexOf('Includes one guest'));
  });

  it('says none of them can be told yet on the ticked channels, keeps the ticks, and ticking SMS makes it the send check', async () => {
    const untold = (guestId: string, name: string, reason: string) => ({
      guestId,
      name,
      reason,
      reasons: [{ channel: 'email', reason }],
      smsOff: true,
    });
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith({}) }),
      'POST /api/events/ev_1/messages/m_1/resend/check': (body) =>
        json(
          (body as { channels: string[] }).channels.includes('sms')
            ? resendCheck({
                people: 2,
                toldByEmail: 0,
                toldByTexts: 2,
                credits: { used: 124, after: 1376 },
              })
            : resendCheck({
                people: 0,
                toldByEmail: 0,
                toldByTexts: 0,
                credits: null,
                leftOutHeld: 1,
                notConfirmed: 0,
                cantBeTold: [
                  untold('g_olu', 'Olu Bello', 'bouncing'),
                  untold('g_tomas', 'Tomás Ferreira', 'no_address'),
                ],
              }),
        ),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Resend to the 2 not reached' }));
    const check = await screen.findByRole('alertdialog');

    expect(within(check).getByText('None of the 2 can be told yet')).toBeTruthy();
    expect(
      within(check).getByText('Leaves out one guest whose delivery is held for credits.'),
    ).toBeTruthy();
    expect(check.textContent).not.toContain('still in progress');
    expect(
      within(check).getByRole('checkbox', { name: 'Email' }).getAttribute('aria-checked'),
    ).toBe('true');
    expect(within(check).getByRole('checkbox', { name: 'SMS' }).getAttribute('aria-checked')).toBe(
      'false',
    );
    expect(within(check).queryByRole('button', { name: /^Send to/u })).toBeNull();
    expect(check.querySelector('.mg-credits')).toBeNull();

    fireEvent.click(within(check).getByRole('checkbox', { name: 'SMS' }));

    expect(await within(check).findByText('Sending to 2 people cannot be undone.')).toBeTruthy();
    expect(within(check).getByRole('button', { name: 'Send to 2 people' })).toBeTruthy();
    expect(
      within(check).getByRole('checkbox', { name: 'Email' }).getAttribute('aria-checked'),
    ).toBe('true');
    expect(check.querySelector('.mg-credits')).not.toBeNull();
  });

  it('with the only channel unticked, reads None of the {n} and names everyone the resend is for', async () => {
    const named = (guestId: string, name: string) => ({
      guestId,
      name,
      reason: null,
      reasons: [],
      smsOff: false,
    });
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith({}) }),
      'POST /api/events/ev_1/messages/m_1/resend/check': (body) =>
        json(
          (body as { channels: string[] }).channels.length === 0
            ? resendCheck({
                people: 0,
                toldByEmail: 0,
                of: 3,
                cantBeTold: [
                  named('g_ada', 'Ada Obi'),
                  named('g_ben', 'Ben Eze'),
                  named('g_tomas', 'Tomás Ferreira'),
                ],
              })
            : resendCheck(),
        ),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Resend to the 2 not reached' }));
    const check = await screen.findByRole('alertdialog');
    await within(check).findByRole('button', { name: 'Send to 2 people' });
    fireEvent.click(within(check).getByRole('checkbox', { name: 'Email' }));

    expect(await within(check).findByText('None of the 3 can be told yet')).toBeTruthy();
    expect(within(check).getByText('Still can’t be told · 3')).toBeTruthy();
    expect(within(check).getByText('Ada Obi')).toBeTruthy();
    expect(within(check).getByText('Ben Eze')).toBeTruthy();
    expect(check.textContent).not.toContain('Tomás Ferreira');
    expect(within(check).queryByRole('button', { name: /^Send to/u })).toBeNull();

    fireEvent.click(within(check).getByRole('button', { name: 'See all 3' }));

    expect(
      within(check)
        .getAllByRole('listitem')
        .map((one) => one.textContent),
    ).toEqual(['Ada Obi', 'Ben Eze', 'Tomás Ferreira']);
  });

  it('lists everyone still unreachable under See all, and comes back to the check', async () => {
    const untold = (guestId: string, name: string) => ({
      guestId,
      name,
      reason: 'no_address',
      reasons: [{ channel: 'email', reason: 'no_address' }],
      smsOff: false,
    });
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith({}) }),
      'POST /api/events/ev_1/messages/m_1/resend/check': () =>
        json(
          resendCheck({
            people: 1,
            toldByEmail: 1,
            of: 4,
            cantBeTold: [
              untold('g_ada', 'Ada Obi'),
              untold('g_ben', 'Ben Eze'),
              untold('g_tomas', 'Tomás Ferreira'),
            ],
          }),
        ),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Resend to the 2 not reached' }));
    const check = await screen.findByRole('alertdialog');
    expect(await within(check).findByText('Still can’t be told · 3')).toBeTruthy();
    expect(check.textContent).not.toContain('Tomás Ferreira');

    fireEvent.click(within(check).getByRole('button', { name: 'See all 3' }));

    expect(
      within(check)
        .getAllByRole('listitem')
        .map((one) => one.textContent),
    ).toEqual([
      'Ada ObiNo email address',
      'Ben EzeNo email address',
      'Tomás FerreiraNo email address',
    ]);
    expect(within(check).queryByRole('button', { name: 'See all 3' })).toBeNull();

    fireEvent.click(within(check).getByRole('button', { name: 'Back to the check' }));

    expect(within(check).getByRole('button', { name: 'See all 3' })).toBeTruthy();
  });

  it('for a message sent with no channel ticked, says Soirely tells them, not again, and names the ticks by that line', async () => {
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: { ...sentWith({}), channels: [] } }),
      'POST /api/events/ev_1/messages/m_1/resend/check': () => json(resendCheck()),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Resend to the 2 not reached' }));
    const check = await screen.findByRole('alertdialog');
    await within(check).findByRole('button', { name: 'Send to 2 people' });

    const line = 'The message is already on their page. Soirely tells them by:';
    expect(within(check).getByText(line)).toBeTruthy();
    expect(within(check).getByRole('group', { name: line })).toBeTruthy();
    expect(
      within(check).getByRole('checkbox', { name: 'Email' }).getAttribute('aria-checked'),
    ).toBe('true');
  });

  it('sends nothing while a changed tick is still being counted, then sends on the ticks counted', async () => {
    const recount: { answer?: (answer: Response) => void } = {};
    const sent = await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith({}) }),
      'POST /api/events/ev_1/messages/m_1/resend/check': (body) =>
        (body as { channels: string[] }).channels.includes('sms')
          ? new Promise<Response>((resolve) => {
              recount.answer = resolve;
            })
          : json(resendCheck()),
      'POST /api/events/ev_1/messages/m_1/resend': () =>
        json({ id: 'm_1', queued: { email: 2, sms: 2 }, notSent: {} }, 202),
    });
    const resent = () =>
      sent.filter((one) => one.line === 'POST /api/events/ev_1/messages/m_1/resend');

    fireEvent.click(screen.getByRole('button', { name: 'Resend to the 2 not reached' }));
    const check = await screen.findByRole('alertdialog');
    await within(check).findByRole('button', { name: 'Send to 2 people' });

    fireEvent.click(within(check).getByRole('checkbox', { name: 'SMS' }));
    const go = within(check).getByRole('button', { name: 'Send to 2 people' });
    expect(go.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(go);
    expect(resent()).toEqual([]);

    await waitFor(() => expect(recount.answer).toBeDefined());
    recount.answer?.(json(resendCheck({ people: 2, toldByEmail: 2, toldByTexts: 2 })));
    await waitFor(() =>
      expect(
        within(check)
          .getByRole('button', { name: 'Send to 2 people' })
          .getAttribute('aria-disabled'),
      ).toBe('false'),
    );
    fireEvent.click(within(check).getByRole('button', { name: 'Send to 2 people' }));

    await waitFor(() => expect(resent()).toHaveLength(1));
    expect(resent()[0]?.body).toEqual({
      channels: ['email', 'sms'],
      guestId: null,
      rates: 'sealed',
    });
  });

  describe('takes only a press begun on the count it shows (sc-224181)', () => {
    const FIVE = { people: 5, of: 5, toldByEmail: 2, toldByTexts: 3 };

    /** The card on Email's two, then SMS ticked; its counts wait for `answer`. */
    async function recounting() {
      const counts: ((answer: Response) => void)[] = [];
      let holding = false;
      const sent = await openWho({
        'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith({}) }),
        'POST /api/events/ev_1/messages/m_1/resend/check': () =>
          holding ? new Promise<Response>((answer) => counts.push(answer)) : json(resendCheck()),
        'POST /api/events/ev_1/messages/m_1/resend': () =>
          json({ id: 'm_1', queued: { email: 2, sms: 3 }, notSent: {} }, 202),
      });
      fireEvent.click(screen.getByRole('button', { name: 'Resend to the 2 not reached' }));
      const check = await screen.findByRole('alertdialog');
      const send = () => within(check).getByRole('button', { name: /^Send to/u });
      await waitFor(() => expect(send().getAttribute('aria-disabled')).toBe('false'));
      holding = true;

      return {
        send,
        tickSms: () => fireEvent.click(within(check).getByRole('checkbox', { name: 'SMS' })),
        answer: async (over: Record<string, unknown> = FIVE) => {
          await waitFor(() => expect(counts).toHaveLength(1));
          await act(async () => counts.pop()?.(json(resendCheck(over))));
          await waitFor(() => expect(send().getAttribute('aria-disabled')).toBe('false'));
        },
        resent: () =>
          sent.filter(({ line }) => line === 'POST /api/events/ev_1/messages/m_1/resend'),
      };
    }

    /** Send turns busy on the press itself, before its request leaves. */
    const heldBack = async (card: Awaited<ReturnType<typeof recounting>>) => {
      expect(card.send().getAttribute('aria-busy')).toBe('false');
      await act(async () => new Promise((done) => setTimeout(done, 20)));
      expect(card.resent()).toEqual([]);
    };
    const lift = (button: HTMLElement) => {
      fireEvent.pointerUp(button);
      fireEvent.click(button, { detail: 1 });
    };

    it('sends nothing for a press begun while it was counting and lifted on the answer, then sends once on a fresh one', async () => {
      const card = await recounting();
      card.tickSms();
      fireEvent.pointerDown(card.send());
      await card.answer();
      expect(card.send().textContent).toBe('Send to 5 people');
      lift(card.send());
      await heldBack(card);
      expect(card.send().textContent).toBe('Send to 5 people');

      fireEvent.pointerDown(card.send());
      lift(card.send());
      await waitFor(() => expect(card.resent()).toHaveLength(1));
      expect(card.resent()[0]?.body).toMatchObject({ channels: ['email', 'sms'] });
    });

    it('sends nothing for a press lifted before the answer', async () => {
      const card = await recounting();
      card.tickSms();
      fireEvent.pointerDown(card.send());
      lift(card.send());
      await card.answer();
      await heldBack(card);
    });

    it('sends nothing for a press begun on one count and lifted on another that reads the same', async () => {
      const card = await recounting();
      fireEvent.pointerDown(card.send());
      card.tickSms();
      await card.answer({ toldByTexts: 2 });
      expect(card.send().textContent).toBe('Send to 2 people');
      lift(card.send());
      await heldBack(card);
    });

    it.each([
      ['a right-click', (button: HTMLElement) => fireEvent.pointerDown(button, { button: 2 })],
      [
        'a cancelled touch',
        (button: HTMLElement) => {
          fireEvent.pointerDown(button, { pointerId: 7, pointerType: 'touch' });
          fireEvent.pointerCancel(button, { pointerId: 7, pointerType: 'touch' });
        },
      ],
    ])(
      'sends once on the first screen reader click after %s and a count that reads the same (sc-225715)',
      async (_how, abandon) => {
        const card = await recounting();
        abandon(card.send());
        card.tickSms();
        await card.answer({ toldByTexts: 2 });
        expect(card.send().textContent).toBe('Send to 2 people');
        await heldBack(card);

        fireEvent.click(card.send());
        await waitFor(() => expect(card.resent()).toHaveLength(1));
        expect(card.resent()[0]?.body).toMatchObject({ channels: ['email', 'sms'] });
      },
    );
  });

  it('turns Try SMS instead off on an event that can’t send, the reason read out, while Mark as told still works', async () => {
    await openWho(
      {
        'GET /api/events/ev_1/messages/m_1': () =>
          json({ message: { ...sentWith({}), textable: ['g_olu'] } }),
      },
      { phase: 'draft', status: 'draft' },
    );
    const olu = screen.getByText('Olu Bello').closest('li') as HTMLElement;
    const trySms = within(olu).getByRole('button', { name: 'Try SMS instead' });

    expect(trySms.getAttribute('aria-disabled')).toBe('true');
    expect(trySms.getAttribute('aria-describedby')).toBeTruthy();
    expect(trySms.hasAttribute('data-off')).toBe(true);
    expect(
      within(olu)
        .getByRole('button', { name: 'Mark as told in person' })
        .getAttribute('aria-disabled'),
    ).toBe('false');
    const resend = screen.getByRole('button', { name: /Resend to the/ });
    const why = resend.previousElementSibling;

    expect(why?.textContent).toBe('This event is a draft. Make it live to write to your guests.');
  });
});

describe('New messages cancelled elsewhere (sc-173263)', () => {
  const restoredLine = 'Cancelled. Nothing was sent; your message is back in the box.';
  const subject = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Subject' });
  const message = () => screen.getByRole('textbox', { name: 'Message' });
  const newButton = () => screen.getByRole('button', { name: 'New' });
  const dinner = () => screen.findByRole('button', { name: /Dinner starts at seven/ });
  const tagged = () => screen.getAllByRole('button', { name: /not sent yet.*Cancelled/ });

  async function openAutomatic() {
    fireEvent.click(screen.getByRole('link', { name: /^Automatic messages/ }));
    await screen.findByRole('heading', { level: 2, name: 'Automatic messages' });
  }

  function automaticExit(delayed: boolean) {
    let pending: Promise<void> | undefined;
    const waitForRoute: WaitForRoute | undefined = delayed
      ? (pathname) => (pathname === '/app/events/ev_1/messages' ? pending : undefined)
      : undefined;

    return {
      waitForRoute,
      async activate(button: HTMLElement) {
        button.focus();
        if (!delayed) {
          fireEvent.click(button, { detail: 0 });
          return;
        }

        let release!: () => void;
        pending = new Promise<void>((resolve) => {
          release = resolve;
        });
        const actEnvironment = Reflect.get(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
        Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', false);
        try {
          button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
          // Keep the destination uncommitted beyond the handoff's frame retries.
          for (let frame = 0; frame < 8; frame += 1)
            await new Promise<number>((resolve) => window.requestAnimationFrame(resolve));
          expect(
            screen.getByRole('heading', { level: 2, name: 'Automatic messages' }),
          ).toBeTruthy();
          expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull();
        } finally {
          Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', actEnvironment);
          await act(async () => release());
        }
      },
    };
  }

  function deferredCancels(onRender?: ProfilerOnRenderCallback, waitForRoute?: WaitForRoute) {
    const dinnerMessage = { ...SENT, state: 'sent', follows: null };
    const first = {
      ...SENT,
      id: 'm_band',
      subject: 'Band call at five',
      message: 'The band plays from 17:00 in the garden.',
      sentAt: '2030-11-10T09:36:00+01:00',
    };
    const second = {
      ...SENT,
      id: 'm_reply',
      subject: null,
      message: 'Please let us know by Friday.',
      sentAt: '2030-11-10T09:38:00+01:00',
    };
    const counts = [first, second].map((draft) => ({
      ...draft,
      kind: 'message',
      firstLine: draft.message,
      state: 'countdown',
      goes: 'countdown',
      sendsAt: new Date(Date.now() + 15_000).toISOString(),
      countdownShownAt: new Date().toISOString(),
      reached: 0,
      deliveries: [],
      follows: null,
    }));
    const answers = new Map<string, (response: Response) => void>();
    const routes: Record<string, Answer> = {};
    for (const one of counts) {
      routes[`GET /api/events/ev_1/messages/${one.id}`] = () => json({ message: one });
      routes[`POST /api/events/ev_1/messages/${one.id}/countdown`] = () =>
        json({ sendsAt: one.sendsAt });
      routes[`DELETE /api/events/ev_1/messages/${one.id}/countdown`] = () =>
        new Promise<Response>((resolve) => answers.set(one.id, resolve));
    }
    const replies = {
      ...routes,
      'GET /api/events/ev_1/messages/m_1': () => json({ message: dinnerMessage }),
      'GET /api/events/ev_1/messages': () =>
        json({
          messages: [dinnerMessage, ...counts].map(({ message: _body, deliveries, ...row }) => ({
            ...row,
            deliveries: deliveries.length,
          })),
        }),
      'POST /api/events/ev_1/messages/check': () =>
        json({ people: 4, toldByEmail: 4, cantBeTold: [], rates: 'sealed' }),
      'POST /api/events/ev_1/messages': () => {
        const sentAt = new Date().toISOString();
        const sendsAt = new Date(Date.now() + 10_000).toISOString();
        return json(
          {
            id: 'm_sent',
            sentAt,
            goesAt: sendsAt,
            message: {
              ...counts[0],
              id: 'm_sent',
              sentAt,
              sendsAt,
            },
          },
          201,
        );
      },
    };
    const sent = onMessages(replies, {}, null, undefined, onRender, waitForRoute);
    const openCounting = async (name: RegExp) => {
      fireEvent.click(await screen.findByRole('button', { name }));
      return screen.findByRole('button', { name: 'Cancel' });
    };
    return {
      sent,
      openCounting,
      async cancel(id: string, name: RegExp, seconds?: number) {
        const button = await openCounting(name);
        if (seconds != null) {
          await act(() => vi.advanceTimersByTimeAsync((10 - seconds) * 1_000 + 250));
          expect(button.parentElement?.textContent).toContain(`Sending in ${seconds}…`);
        }
        fireEvent.click(button);
        await waitFor(() => expect(answers.has(id)).toBe(true));
        return () => answers.get(id)?.(new Response(null, { status: 204 }));
      },
    };
  }

  it.each(
    ['a follow-up', 'another New'].flatMap((where) => [
      { where, delay: 0, seconds: undefined },
      { where, delay: 6_000, seconds: 9 },
      { where, delay: 30_000, seconds: 1 },
    ]),
  )(
    'keeps focus and words in $where with a $delay ms Cancel response and restores the draft from its row',
    async ({ where, delay, seconds }) => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      let opening = false;
      let focusedWhenOpened: boolean | undefined;
      const { cancel } = deferredCancels(() => {
        if (opening && focusedWhenOpened === undefined && screen.queryByText(restoredLine) != null)
          focusedWhenOpened = document.activeElement === message();
      });
      const answer = await cancel('m_band', /Band call at five/, seconds);
      if (where === 'a follow-up') {
        fireEvent.click(await dinner());
        fireEvent.change(await screen.findByRole('textbox', { name: 'Write a follow-up' }), {
          target: { value: 'P' },
        });
      } else {
        fireEvent.click(newButton());
        fireEvent.change(await screen.findByRole('textbox', { name: 'Subject' }), {
          target: { value: 'Reply by Friday' },
        });
      }
      const box = await screen.findByRole('textbox', { name: 'Message' });
      writeMessage(box, 'Parking is round the back');
      box.focus();
      const selection = window.getSelection();
      selection?.collapse(box.firstChild, 4);
      if (delay > 0) await act(() => vi.advanceTimersByTimeAsync(delay));
      expect(screen.queryByRole('button', { name: /not sent yet.*Cancelled/ })).toBeNull();
      expect(screen.queryByText(restoredLine)).toBeNull();
      await act(async () => answer());
      const row = await screen.findByRole('button', {
        name: /Band call at five.*not sent yet.*09:36.*Cancelled/,
      });
      const announcement = await screen.findAllByText('Cancelled.');
      expect(announcement).toHaveLength(1);
      expect(announcement[0]?.getAttribute('role')).toBe('status');
      expect(tagged()).toHaveLength(1);
      expect(screen.queryByText(restoredLine)).toBeNull();
      expect(message()).toBe(box);
      expect(document.activeElement).toBe(box);
      expect(box.textContent).toBe('Parking is round the back');
      expect(selection?.anchorOffset).toBe(4);
      if (where === 'another New') expect(subject().value).toBe('Reply by Friday');
      else expect(screen.getByRole('log', { name: 'Dinner starts at seven' })).toBeTruthy();

      opening = true;
      fireEvent.click(row);
      expect(await screen.findByText(restoredLine)).toBeTruthy();
      expect(subject().value).toBe('Band call at five');
      expect(message().textContent).toBe('The band plays from 17:00 in the garden.');
      expect(focusedWhenOpened).toBe(true);
      await waitFor(() => expect(document.activeElement).toBe(message()));
      expect(screen.queryByRole('button', { name: /not sent yet.*Cancelled/ })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Who it reached' })).toBeNull();
      if (where === 'another New') {
        const waiting = screen
          .getAllByRole('button', { name: /^New message,.*not sent yet/ })
          .find((one) => one.getAttribute('aria-current') == null);
        expect(waiting).toBeDefined();
        fireEvent.click(waiting!);
        expect(subject().value).toBe('Reply by Friday');
        expect(message().textContent).toBe('Parking is round the back');
      } else {
        fireEvent.click(await dinner());
        expect((await screen.findByRole('textbox', { name: 'Message' })).textContent).toBe(
          'Parking is round the back',
        );
      }
    },
  );

  const automaticTransitions = [
    { timing: 'immediately', delayed: false },
    { timing: 'after a delayed render', delayed: true },
  ];

  it.each(automaticTransitions)(
    'focuses the returned Message when its Cancelled row closes Automatic messages $timing',
    async ({ delayed }) => {
      const exit = automaticExit(delayed);
      const { cancel } = deferredCancels(undefined, exit.waitForRoute);
      const answer = await cancel('m_band', /Band call at five/);
      fireEvent.click(await dinner());
      answer();
      const row = await screen.findByRole('button', { name: /Band call at five.*Cancelled/ });
      await openAutomatic();

      await exit.activate(row);

      expect(await screen.findByText(restoredLine)).toBeTruthy();
      expect(subject().value).toBe('Band call at five');
      expect(message().textContent).toBe('The band plays from 17:00 in the garden.');
      expect(document.activeElement).toBe(message());
    },
  );

  it.each(automaticTransitions)(
    'focuses the waiting Message when New closes Automatic messages $timing',
    async ({ delayed }) => {
      const exit = automaticExit(delayed);
      deferredCancels(undefined, exit.waitForRoute);
      await dinner();
      fireEvent.click(newButton());
      fireEvent.change(subject(), { target: { value: 'Reply by Friday' } });
      writeMessage(message(), 'Parking is round the back');
      await openAutomatic();

      await exit.activate(newButton());

      expect(
        (await screen.findByRole<HTMLInputElement>('textbox', { name: 'Subject' })).value,
      ).toBe('Reply by Friday');
      expect(message().textContent).toBe('Parking is round the back');
      expect(document.activeElement).toBe(message());
    },
  );

  it('orders both by send time and removes only the draft that was sent', async () => {
    const { cancel, openCounting, sent } = deferredCancels();
    await openCounting(/Please let us know by Friday/);
    const band = await cancel('m_band', /Band call at five/);
    const reply = await cancel('m_reply', /Please let us know by Friday/);
    fireEvent.click(await dinner());
    reply();
    band();
    await waitFor(() => expect(tagged()).toHaveLength(2));
    expect(tagged().map((row) => row.getAttribute('aria-label'))).toEqual([
      'New message, To all guests · not sent yet, 09:38, Cancelled',
      'Band call at five, To all guests · not sent yet, 09:36, Cancelled',
    ]);
    fireEvent.click(newButton());
    expect(subject().value).toBe('');
    fireEvent.click(tagged()[1]!);
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(await screen.findByRole('button', { name: /Send to .* people/ }));
    await screen.findByRole('button', { name: 'Cancel' });
    expect(tagged()).toHaveLength(1);
    expect(tagged()[0]?.getAttribute('aria-label')).toContain('09:38');
    expect(sent.find(({ line }) => line === 'POST /api/events/ev_1/messages')?.body).toMatchObject({
      subject: 'Band call at five',
      audience: 'all',
      goes: 'countdown',
    });
  });

  it('opens the latest ordinary draft with New and drops it after both fields are emptied', async () => {
    deferredCancels();
    fireEvent.click(await dinner());
    fireEvent.click(newButton());
    fireEvent.change(subject(), { target: { value: 'Reply by Friday' } });
    fireEvent.click(await dinner());
    expect(screen.getByRole('button', { name: /^New message,.*not sent yet/ })).toBeTruthy();
    fireEvent.click(newButton());
    expect(subject().value).toBe('Reply by Friday');
    await waitFor(() => expect(document.activeElement).toBe(message()));
    fireEvent.change(subject(), { target: { value: ' ' } });
    fireEvent.click(await dinner());
    expect(screen.queryByRole('button', { name: /^New message,.*not sent yet/ })).toBeNull();
  });
});

describe('Tell on WhatsApp in Who it reached (sc-115363)', () => {
  const line = (guestId: string, name: string, state: string, reason: string | null = null) => ({
    guestId,
    name,
    channel: 'email',
    state,
    held: null,
    reason,
    code: null,
    at: '2026-10-26T15:00:00+00:00',
  });
  const NOTICE = 'Folake has news about Adaeze and Tunde. Read it: https://soirely.test/i/tok_olu';
  const marked = { g_olu: { by: 'Folake Adeyemi', at: '2026-10-26T16:00:00+00:00' } };
  const sentWith = (told: Record<string, unknown>, more: Record<string, unknown> = {}) => ({
    ...SENT,
    reached: 1 + Object.keys(told).length,
    deliveries: [
      line('g_ada', 'Ada Obi', 'delivered'),
      line('g_olu', 'Olu Bello', 'bounced'),
      line('g_tomas', 'Tomás Ferreira', 'not_sent', 'no_address'),
    ],
    told,
    textable: [],
    whatsAppable: Object.keys(told).includes('g_olu') ? [] : ['g_olu'],
    ...more,
  });
  const tellAnswer = () =>
    json({ guests: { g_olu: { mobile: '+234 803 123 4567', text: NOTICE } } });

  async function openWho(answers: Record<string, Answer>, event: Record<string, unknown> = {}) {
    const sent = onMessages(
      {
        'GET /api/events/ev_1/messages': () =>
          json({ messages: [{ ...sentWith({}), message: undefined, deliveries: 3 }] }),
        'GET /api/events/ev_1/messages/m_1/whatsapp': tellAnswer,
        ...answers,
      },
      event,
    );

    fireEvent.click(
      (await screen.findAllByRole('button', { name: /Dinner starts at seven/ }))[0] as HTMLElement,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Who it reached/ }));
    await screen.findByRole('heading', { name: /^Reached/, level: 2 });

    return sent;
  }

  const row = (name: string) => screen.getByText(name).closest('li') as HTMLElement;
  const tellLink = () =>
    waitFor(() => {
      const link = within(row('Olu Bello')).getByRole('link', {
        name: 'Tell on WhatsApp, Olu Bello',
      });
      expect(link.getAttribute('href')).not.toBeNull();
      return link;
    });
  const offLink = () =>
    within(row('Olu Bello')).findByRole('link', { name: 'Tell on WhatsApp, Olu Bello' });

  beforeEach(() => sessionStorage.clear());

  it('offers it to whom the API names, before Mark as told in person, opening the host’s WhatsApp with the notice', async () => {
    const sent = await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith({}) }),
    });
    const link = await tellLink();

    expect(link.getAttribute('href')).toBe(
      `whatsapp://send?phone=2348031234567&text=${encodeURIComponent(NOTICE)}`,
    );
    expect(link.textContent).toBe('Tell on WhatsApp');
    expect(
      [...row('Olu Bello').querySelectorAll('.mg-acts > *')].map((one) => one.textContent),
    ).toEqual(['Fix email address', 'Tell on WhatsApp', 'Mark as told in person']);
    expect(
      within(row('Tomás Ferreira')).queryByRole('link', { name: /Tell on WhatsApp/ }),
    ).toBeNull();
    expect(sent.every((one) => !/whatsapp\.com|wa\.me/u.test(one.line))).toBe(true);
  });

  it('says Stopped texts on the row of a guest whose number stopped texts, though no text went, and offers no Tell', async () => {
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () =>
        json({
          message: sentWith(
            {},
            {
              deliveries: [
                line('g_ada', 'Ada Obi', 'delivered'),
                line('g_olu', 'Olu Bello', 'bounced'),
                line('g_kemi', 'Kemi Bello', 'sent'),
              ],
              textsStopped: ['g_kemi'],
            },
          ),
        }),
    });
    await tellLink();

    const kemi = row('Kemi Bello').closest('.mg-person') as HTMLElement;
    expect(within(kemi).getByText('Stopped texts')).toBeTruthy();
    expect(within(kemi).queryByRole('link', { name: /Tell on WhatsApp/ })).toBeNull();
    expect(
      within(row('Olu Bello').closest('.mg-person') as HTMLElement).queryByText('Stopped texts'),
    ).toBeNull();
  });

  it('asks on the row once pressed; Not sent records nothing and goes back to the press', async () => {
    const sent = await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith({}) }),
    });
    fireEvent.click(await tellLink());

    const question = await within(row('Olu Bello')).findByRole('group', {
      name: 'Told Olu Bello on WhatsApp?',
    });
    await waitFor(() => expect(document.activeElement).toBe(question));
    expect(question.getAttribute('aria-describedby')).not.toBeNull();
    expect(question.textContent).toContain(
      'If WhatsApp didn’t open, use Mark as told in person once you’ve told them another way.',
    );
    expect(
      within(row('Olu Bello')).queryByRole('button', { name: 'Mark as told in person' }),
    ).toBeNull();
    expect(row('Olu Bello').textContent).toContain('Bounced');

    fireEvent.click(within(question).getByRole('button', { name: 'Not sent' }));

    const again = await tellLink();
    await waitFor(() => expect(document.activeElement).toBe(again));
    expect(sent.some((one) => one.line.startsWith('PUT '))).toBe(false);
  });

  it('marks them told from Mark as told, counts them reached, and moves focus to the list’s heading', async () => {
    let told: Record<string, unknown> = {};
    const sent = await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith(told) }),
      'PUT /api/events/ev_1/messages/m_1/told/g_olu': () => {
        told = marked;
        return new Response(null, { status: 204 });
      },
    });
    fireEvent.click(await tellLink());
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as told' }));

    expect(await screen.findByText('Olu Bello is marked as told.')).toBeTruthy();
    expect(sent.some((one) => one.line === 'PUT /api/events/ev_1/messages/m_1/told/g_olu')).toBe(
      true,
    );
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Reached 2 of 3', level: 2 })).toBeTruthy(),
    );
    const heading = screen.getByRole('heading', { name: 'Not reached · 1', level: 3 });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(screen.queryByText('Olu Bello')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /^Marked as told/ }));
    expect(within(row('Olu Bello')).getByText(toldLine('Folake Adeyemi', '.+'))).toBeTruthy();
    expect(screen.queryByRole('group', { name: /on WhatsApp\?/ })).toBeNull();
  });

  it('marks them told with a filter on: they leave the filtered list, the filter stays, and focus goes to the heading', async () => {
    let told: Record<string, unknown> = {};
    const withKemi = () => {
      const message = sentWith(told);
      return {
        ...message,
        deliveries: [...message.deliveries, line('g_kemi', 'Kemi Bello', 'bounced')],
      };
    };
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: withKemi() }),
      'PUT /api/events/ev_1/messages/m_1/told/g_olu': () => {
        told = marked;
        return new Response(null, { status: 204 });
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    fireEvent.click(await screen.findByRole('menuitemradio', { name: /^Bounced/ }));
    fireEvent.click(await tellLink());
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as told' }));

    expect(await screen.findByText('Olu Bello is marked as told.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Olu Bello')).toBeNull());
    const heading = document.querySelector('[data-focus="not-reached"]');
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(row('Kemi Bello')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    expect(
      screen.getByRole('menuitemradio', { name: /^Bounced/ }).getAttribute('aria-checked'),
    ).toBe('true');
  });

  it.each([
    ['Everyone', 'their name, while their row stays listed', () => screen.getByText('Olu Bello')],
    [
      'Not reached',
      'the heading, once their row has left the list',
      () => document.querySelector('[data-focus="not-reached"]'),
    ],
  ])(
    'moves focus from a question that goes by itself, with %s shown, to %s',
    async (show, _where, target) => {
      let olu = false;
      await openWho({
        'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith(olu ? marked : {}) }),
      });
      fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
      fireEvent.click(
        await screen.findByRole('menuitemradio', { name: new RegExp(`^${show}`, 'u') }),
      );
      fireEvent.click(await tellLink());
      const question = await within(row('Olu Bello')).findByRole('group', {
        name: 'Told Olu Bello on WhatsApp?',
      });
      await waitFor(() => expect(document.activeElement).toBe(question));

      olu = true;
      act(() => hubMessage(realtimeTopic('EventMessages', 'ev_1'))?.({ type: 'told' }));

      await waitFor(() =>
        expect(screen.queryByRole('group', { name: 'Told Olu Bello on WhatsApp?' })).toBeNull(),
      );
      await waitFor(() => expect(document.activeElement).toBe(target()));
      expect(document.activeElement).not.toBe(document.body);
    },
  );

  it('keeps the question when the mark fails, and drops it on a 403 with focus on their name', async () => {
    let refuse = 503;
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith({}) }),
      'PUT /api/events/ev_1/messages/m_1/told/g_olu': () => problem('nope', refuse),
    });
    fireEvent.click(await tellLink());
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as told' }));

    expect(
      await screen.findByText('Not saved. Olu Bello is still not reached. Try again.'),
    ).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Told Olu Bello on WhatsApp?' })).toBeTruthy();

    refuse = 403;
    fireEvent.click(screen.getByRole('button', { name: 'Mark as told' }));
    await waitFor(() =>
      expect(screen.queryByRole('group', { name: 'Told Olu Bello on WhatsApp?' })).toBeNull(),
    );
    await waitFor(() => expect(document.activeElement).toBe(screen.getByText('Olu Bello')));
  });

  it('reads the notice again when the window comes back, so a link replaced meanwhile is the one pressed', async () => {
    let notice = NOTICE;
    await openWho({
      'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith({}) }),
      'GET /api/events/ev_1/messages/m_1/whatsapp': () =>
        json({ guests: { g_olu: { mobile: '+234 803 123 4567', text: notice } } }),
    });
    await tellLink();

    notice = 'Folake has news about Adaeze and Tunde. Read it: https://soirely.test/i/tok_new';
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });

    await waitFor(async () =>
      expect((await tellLink()).getAttribute('href')).toBe(
        `whatsapp://send?phone=2348031234567&text=${encodeURIComponent(notice)}`,
      ),
    );
  });

  it('keeps the question through a reload of the tab', async () => {
    await openWho({ 'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith({}) }) });
    fireEvent.click(await tellLink());
    await screen.findByRole('group', { name: 'Told Olu Bello on WhatsApp?' });
    cleanup();

    await openWho({ 'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith({}) }) });
    expect(await screen.findByRole('group', { name: 'Told Olu Bello on WhatsApp?' })).toBeTruthy();
  });

  it('drops the question, recording nothing, once the person is reached meanwhile', async () => {
    let tomas: Record<string, unknown> = {};
    let olu = false;
    const sent = await openWho({
      'GET /api/events/ev_1/messages/m_1': () =>
        json({ message: sentWith({ ...tomas, ...(olu ? marked : {}) }) }),
      'PUT /api/events/ev_1/messages/m_1/told/g_tomas': () => {
        tomas = { g_tomas: { by: 'Kemi Bello', at: '2026-10-26T16:00:00+00:00' } };
        olu = true;
        return new Response(null, { status: 204 });
      },
    });
    fireEvent.click(await tellLink());
    await screen.findByRole('group', { name: 'Told Olu Bello on WhatsApp?' });

    fireEvent.click(
      within(row('Tomás Ferreira')).getByRole('button', { name: 'Mark as told in person' }),
    );

    await waitFor(() =>
      expect(screen.queryByRole('group', { name: 'Told Olu Bello on WhatsApp?' })).toBeNull(),
    );
    expect(sent.some((one) => one.line === 'PUT /api/events/ev_1/messages/m_1/told/g_olu')).toBe(
      false,
    );
    await waitFor(() =>
      expect(sessionStorage.getItem('soirely:whatsapp-asked:ev_1:reached:m_1')).toBeNull(),
    );
  });

  it('is unavailable, with no address, on an event that can’t send, while Mark as told in person works', async () => {
    const sent = await openWho(
      {
        'GET /api/events/ev_1/messages/m_1': () => json({ message: sentWith({}) }),
        'PUT /api/events/ev_1/messages/m_1/told/g_olu': () => new Response(null, { status: 204 }),
      },
      { phase: 'draft', status: 'draft' },
    );
    const off = await offLink();

    expect(off.getAttribute('href')).toBeNull();
    expect(off.getAttribute('aria-disabled')).toBe('true');
    expect(off.getAttribute('tabindex')).toBe('0');
    expect(off.getAttribute('aria-describedby')).not.toBeNull();
    fireEvent.click(off);
    expect(screen.queryByRole('group', { name: /on WhatsApp\?/ })).toBeNull();
    expect(sent.some((one) => one.line.endsWith('/whatsapp'))).toBe(false);

    fireEvent.click(
      within(row('Olu Bello')).getByRole('button', { name: 'Mark as told in person' }),
    );
    await waitFor(() =>
      expect(sent.some((one) => one.line === 'PUT /api/events/ev_1/messages/m_1/told/g_olu')).toBe(
        true,
      ),
    );
  });
});
