import { forgetCountdowns } from '@soirely/domain';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import i18next from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';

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

const GUESTS = [
  { id: 'g_ada', name: 'Ada Obi', flag: null, email: 'ada@example.test', language: 'en' },
  { id: 'g_bisi', name: 'Bisi Ade', flag: null, email: 'bisi@example.test', language: 'en' },
];

const SCHEDULED = {
  id: 'm_1',
  subject: 'Dinner',
  message: 'Dinner starts at seven',
  firstLine: 'Dinner starts at seven',
  audience: 'conditions',
  conditions: [{ type: 'coming' }],
  guestIds: [],
  channels: ['email'],
  sentBy: 'Folake Adeyemi',
  sentAt: '2026-10-21T09:00:00+00:00',
  state: 'scheduled',
  goes: 'later',
  goesAt: '2030-11-15T10:00:00+00:00',
  sendsAt: null,
  wentAt: null,
  people: null,
  reached: 0,
  count: 1,
  paused: false,
  tooLateAfterHours: 48,
  cancelledBy: null,
  reason: null,
  endedAt: null,
  follows: null,
  version: 1,
};

const CHECK = {
  people: 2,
  toldByEmail: 2,
  toldByTexts: 0,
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
  credits: null,
  alreadyInvited: [],
  alreadyInvitedChoice: false,
};

const FAILED = 'We could not count the guests for this audience.';
const NAMES_LOST = 'The guest list did not load.';
const NOBODY = 'No guests chosen yet, so there is nobody to preview it as.';
const REFUSED = 'Nobody matches these conditions, so there is no one to send it to.';
const LOST_MS = 10_000;

type Kind = 'notInvited' | 'coming' | 'notReplied';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });
}

const matching = (kind: Kind, ids: readonly string[]) => (): Response => {
  const guests = GUESTS.filter((one) => ids.includes(one.id));

  return json({
    count: guests.length,
    conditions: [{ type: kind }],
    guests: guests.map(({ id, name }) => ({ id, name, email: true, mobile: true })),
  });
};

const unavailable = (): Response =>
  json({ type: 'https://soirely.com/errors/unavailable', title: 'No.', status: 503 }, 503);

const nobodyMatches = (): Response =>
  json(
    {
      type: 'https://soirely.com/errors/validation',
      title: 'No.',
      status: 422,
      violations: [{ propertyPath: 'conditions', code: 'nobody_matches', title: 'Nobody.' }],
    },
    422,
  );

/** Each audience's counts, held until the test answers them. */
function counts() {
  const held: Record<Kind, ((answer: Response) => void)[]> = {
    notInvited: [],
    coming: [],
    notReplied: [],
  };

  return {
    ask: (kind: Kind) => new Promise<Response>((resolve) => held[kind].push(resolve)),
    asked: (kind: Kind) => held[kind].length,
    answer: async (kind: Kind, with_: () => Response) => {
      await vi.waitFor(() => expect(held[kind].length).toBeGreaterThan(0));
      await act(async () => {
        for (const reply of held[kind].splice(0)) reply(with_());
        await Promise.resolve();
      });
    },
  };
}

type Held = ReturnType<typeof counts>;

function open(
  held: Held,
  state: unknown,
  { check = () => json(CHECK) }: { check?: () => Response | Promise<Response> } = {},
): { line: string; body: unknown }[] {
  const organisation = membership({ id: 'org_1', name: 'Ìrè Events' });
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
  const sent: { line: string; body: unknown }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    sent.push({ line, body });
    const previewed = GUESTS.find(({ id }) => line.endsWith(`/messages/preview/${id}`));
    if (previewed != null)
      return json({
        guest: { ...previewed, greetAs: null, languageFrom: 'organisation' },
        notices: [
          {
            channel: 'email',
            subject: 'Adaeze and Tunde',
            from: 'Ìrè Events',
            text: 'Dear guest,',
          },
        ],
      });
    switch (line) {
      case 'GET /api/events/ev_1':
        return json({ event: EVENT });
      case 'GET /api/events/ev_1/notices':
        return json({ items: [], guests: 0, name: null });
      case 'GET /api/events/ev_1/messages': {
        const { message: _message, ...row } = SCHEDULED;
        return json({ messages: [{ ...row, deliveries: 0 }] });
      }
      case 'GET /api/events/ev_1/messages/m_1':
        return json({ message: { ...SCHEDULED, deliveries: [] } });
      case 'PUT /api/events/ev_1/messages/m_1':
        return json({ message: { ...SCHEDULED, deliveries: [], version: 2 } });
      case 'GET /api/events/ev_1/conversations':
        return json({ waiting: 0, notMatched: 0, conversations: [] });
      case 'GET /api/events/ev_1/messages/guests':
        return json({ guests: GUESTS });
      case 'GET /api/events/ev_1/messages/audiences':
        return json({ audiences: [], groups: [] });
      case 'POST /api/events/ev_1/messages/audience': {
        const { conditions } = body as { conditions: { type: Kind }[] };
        return held.ask(conditions[0]?.type ?? 'coming');
      }
      case 'POST /api/events/ev_1/messages/check':
        return check();
      default:
        return json({});
    }
  });
  render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: [{ pathname: '/app/events/ev_1/messages', state }],
      })}
    />,
  );

  return sent;
}

const at = (key: string): HTMLElement =>
  document.querySelector(`[data-focus="${key}"]`) as HTMLElement;
const preview = (): HTMLElement => at('preview');
const chip = (): HTMLElement => at('to-chip');
const off = (): string | null => preview().getAttribute('aria-disabled');
const note = (): HTMLTextAreaElement =>
  screen.getByRole('textbox', { name: /^Note for your guests/u });
const subject = (): HTMLInputElement => screen.getByRole('textbox', { name: 'Subject' });

async function ms(count: number): Promise<void> {
  await act(() => vi.advanceTimersByTimeAsync(count));
}

function pick(name: RegExp): void {
  if (screen.queryByRole('dialog', { name: 'To' }) == null) fireEvent.click(chip());
  fireEvent.click(within(screen.getByRole('dialog', { name: 'To' })).getByRole('radio', { name }));
}

const toRow = (name: RegExp): string | null | undefined =>
  within(screen.getByRole('dialog', { name: 'To' }))
    .getByRole('radio', { name })
    .closest('label')?.textContent;

function waiting(): void {
  expect(off()).toBe('true');
  expect(preview().hasAttribute('disabled')).toBe(false);
  expect(preview().getAttribute('aria-describedby')).toBeNull();
  expect(screen.queryByText(NOBODY)).toBeNull();
  expect(screen.queryByText(FAILED)).toBeNull();
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  fireEvent.click(preview());
  expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
}

async function lost(): Promise<HTMLElement> {
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain(FAILED);
  expect(screen.queryByText(NOBODY)).toBeNull();
  expect(off()).toBe('true');

  return within(alert).getByRole('button', { name: 'Try again' });
}

async function found(): Promise<void> {
  await vi.waitFor(() => expect(off()).toBe('false'));
  expect(screen.queryByText(NOBODY)).toBeNull();
  expect(screen.queryByText(FAILED)).toBeNull();
}

async function nobody(): Promise<void> {
  const line = (await screen.findByText(NOBODY)).closest('p');
  expect(off()).toBe('true');
  expect(preview().getAttribute('aria-describedby')).toBe(line?.id);
  expect(screen.queryByText(FAILED)).toBeNull();
}

interface Flow {
  kind: Kind;
  open: (held: Held) => Promise<{ line: string; body: unknown }[]>;
  type: () => void;
  typed: () => void;
  field: () => HTMLElement;
}

const INVITATION: Flow = {
  kind: 'notInvited',
  open: async (held) => {
    const sent = open(held, { invite: 'notInvited' });
    await screen.findByRole('textbox', { name: /^Note for your guests/u });
    await ms(1000);

    return sent;
  },
  type: () => void fireEvent.change(note(), { target: { value: 'Dress code: sunset.' } }),
  typed: () => expect(note().value).toBe('Dress code: sunset.'),
  field: note,
};

const EDIT: Flow = {
  kind: 'coming',
  open: async (held) => {
    const sent = open(held, null);
    fireEvent.click(await screen.findByRole('button', { name: /^Dinner/u }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    await screen.findByRole('textbox', { name: 'Subject' });
    await ms(1000);

    return sent;
  },
  type: () => void fireEvent.change(subject(), { target: { value: 'Dinner at eight' } }),
  typed: () => expect(subject().value).toBe('Dinner at eight'),
  field: subject,
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  forgetCountdowns();
  await i18next.changeLanguage('en');
});

describe.each([
  ['Send invitations', INVITATION],
  ['Edit on a Scheduled message', EDIT],
])('%s while its guests are counted (sc-204243)', (_name, flow) => {
  it('waits for the count, then opens Preview as a guest it found, changing nothing', async () => {
    const held = counts();
    const sent = await flow.open(held);
    waiting();
    await held.answer(flow.kind, matching(flow.kind, ['g_bisi']));
    await found();
    fireEvent.click(preview());

    expect(await screen.findByRole('heading', { name: 'As Bisi Ade will see it' })).toBeTruthy();
    expect(sent.some(({ line }) => /^(PATCH|PUT|POST .*\/messages$)/u.test(line))).toBe(false);
  });

  it('says there is nobody once the count is zero', async () => {
    const held = counts();
    await flow.open(held);
    waiting();
    await held.answer(flow.kind, matching(flow.kind, []));
    await nobody();
  });

  it.each([
    ['is refused', async (held: Held) => held.answer(flow.kind, unavailable)],
    ['never comes', async () => ms(LOST_MS)],
  ])('says so when the count %s, and Try again counts the same guests', async (_how, lose) => {
    const held = counts();
    const sent = await flow.open(held);
    flow.type();
    flow.field().focus();
    await lose(held);
    const first = await lost();
    expect(document.activeElement).toBe(flow.field());

    first.focus();
    fireEvent.click(first);
    expect(document.activeElement).toBe(preview());
    waiting();
    await ms(1000);
    await lose(held);
    const second = await lost();
    expect(second).not.toBe(first);
    expect(document.activeElement).toBe(preview());

    fireEvent.click(second);
    await ms(1000);
    await held.answer(flow.kind, matching(flow.kind, ['g_bisi']));
    await found();
    expect(document.activeElement).toBe(preview());
    flow.typed();
    const asked = sent.filter(({ line }) => line.endsWith('/messages/audience'));
    expect(asked.map(({ body }) => body)).toEqual(
      Array(3).fill({ conditions: [{ type: flow.kind }] }),
    );
    expect(sent.some(({ line }) => /^(PATCH|PUT|POST .*\/messages$)/u.test(line))).toBe(false);
  });

  it('says there is nobody when Try again finds nobody', async () => {
    const held = counts();
    await flow.open(held);
    await held.answer(flow.kind, unavailable);
    fireEvent.click(await lost());
    await ms(1000);
    await held.answer(flow.kind, matching(flow.kind, []));
    await nobody();
    expect(document.activeElement).toBe(preview());
  });

  it.each([
    ['es', 'No se ha podido contar a los invitados de este público.', 'Reintentar'],
    ['fr', 'Impossible de compter les invités de cette audience.', 'Réessayer'],
    ['pt', 'Não foi possível contar os convidados deste público.', 'Tentar novamente'],
  ])('says it in %s', async (locale, line, action) => {
    const held = counts();
    await flow.open(held);
    await held.answer(flow.kind, unavailable);
    await lost();
    await act(() => i18next.changeLanguage(locale));

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain(line);
    expect(within(alert).getByRole('button', { name: action })).toBeTruthy();
  });
});

describe('The invitation’s To while it is counted (sc-204243)', () => {
  it('drops the earlier number from To and its list when another audience is chosen', async () => {
    const held = counts();
    await INVITATION.open(held);
    expect(chip().textContent).toBe('Not yet invited');
    await held.answer('notInvited', matching('notInvited', ['g_ada', 'g_bisi']));
    await vi.waitFor(() => expect(chip().textContent).toBe('Not yet invited · 2'));
    expect(screen.getByRole('heading', { name: /As Ada Obi will see it/u })).toBeTruthy();

    pick(/^Hasn’t replied/u);
    expect(chip().textContent).toBe('Hasn’t replied');
    expect(toRow(/^Hasn’t replied/u)).toBe('Hasn’t replied');
    expect(screen.queryByRole('heading', { name: /will see it/u })).toBeNull();
    waiting();

    await ms(1000);
    await held.answer('notReplied', matching('notReplied', ['g_bisi']));
    await vi.waitFor(() => expect(chip().textContent).toBe('Hasn’t replied · 1'));
    expect(toRow(/^Hasn’t replied/u)).toBe('Hasn’t replied1');
    await found();
  });

  it.each([
    ['zero', matching('notReplied', [])],
    ['failure', unavailable],
  ])('keeps the current audience when an earlier one’s %s arrives late', async (_how, late) => {
    const held = counts();
    await INVITATION.open(held);
    await held.answer('notInvited', matching('notInvited', ['g_ada', 'g_bisi']));
    pick(/^Hasn’t replied/u);
    await ms(1000);
    pick(/^Coming/u);
    await ms(1000);
    await held.answer('coming', matching('coming', ['g_ada']));
    await vi.waitFor(() => expect(chip().textContent).toBe('Coming · 1'));

    await held.answer('notReplied', late);
    await ms(LOST_MS);
    expect(chip().textContent).toBe('Coming · 1');
    await found();
  });

  it('clears the failure at once when To changes', async () => {
    const held = counts();
    await INVITATION.open(held);
    await held.answer('notInvited', unavailable);
    await lost();

    pick(/^Coming/u);
    expect(chip().textContent).toBe('Coming');
    waiting();
    await ms(1000);
    await held.answer('coming', matching('coming', ['g_ada']));
    await found();
  });

  const send = (): void => void fireEvent.click(screen.getByRole('button', { name: 'Send' }));

  it('leaves it to the check to say nobody while the count is not known', async () => {
    const held = counts();
    open(held, { invite: 'notInvited' }, { check: nobodyMatches });
    await screen.findByRole('textbox', { name: /^Note for your guests/u });
    await ms(1000);
    await held.answer('notInvited', unavailable);
    await lost();
    send();

    expect(await screen.findByText(REFUSED)).toBeTruthy();
    await nobody();
    expect(chip().textContent).toBe('Not yet invited · 0');
  });

  it('counts the guests the check leaves out as part of To', async () => {
    const held = counts();
    open(
      held,
      { invite: 'notInvited' },
      {
        check: () =>
          json({
            ...CHECK,
            people: 1,
            alreadyInvited: [{ guestId: 'g_ada', name: 'Ada Obi', how: null, by: null, at: null }],
            alreadyInvitedChoice: true,
          }),
      },
    );
    await screen.findByRole('textbox', { name: /^Note for your guests/u });
    pick(/^Coming/u);
    await ms(1000);
    await held.answer('coming', unavailable);
    await lost();
    send();

    await screen.findByRole('button', { name: 'Send to 1 person' });
    expect(chip().textContent).toBe('Coming · 2');
    fireEvent.click(screen.getByRole('button', { name: 'Change it' }));
    await ms(1000);
    await held.answer('coming', unavailable);
    expect((await screen.findByRole('alert')).textContent).toContain(NAMES_LOST);
    expect(off()).toBe('true');
  });

  it('closes an open check when the count finds nobody', async () => {
    const held = counts();
    await INVITATION.open(held);
    send();
    await screen.findByRole('button', { name: 'Send to 2 people' });
    await held.answer('notInvited', matching('notInvited', []));

    await nobody();
    expect(screen.queryByRole('button', { name: 'Send to 2 people' })).toBeNull();
    const line = screen.getByText(REFUSED).closest('[data-focus="refused"]');
    await vi.waitFor(() => expect(document.activeElement).toBe(line));
  });
});

describe('The invitation’s SMS and WhatsApp reach while its guests are counted (sc-204243)', () => {
  const REACH = {
    ...CHECK,
    toldByWhatsApp: 1,
    insteadOfTexts: 1,
    cantBeToldByTexts: [
      { guestId: 'g_ada', name: 'Ada Obi', reason: 'sms_destination_unavailable' },
    ],
    cantBeToldByWhatsApp: [{ guestId: 'g_ada', name: 'Ada Obi', reason: 'us_number' }],
  };
  const LINES = ['sms-reach', 'whatsapp-reach', 'instead-of-sms'];
  const shown = (): string[] => LINES.filter((line) => screen.queryByTestId(line) != null);

  async function reached(held: Held): Promise<void> {
    const sent = open(held, { invite: 'notInvited' }, { check: () => json(REACH) });
    await screen.findByRole('textbox', { name: /^Note for your guests/u });
    for (const name of ['SMS', 'WhatsApp']) {
      const box = screen.getByRole('checkbox', { name });
      if (box.getAttribute('aria-checked') !== 'true') fireEvent.click(box);
    }
    await ms(1000);
    expect(sent.filter(({ line }) => line.endsWith('/messages/check')).at(-1)?.body).toMatchObject({
      channels: ['email', 'sms', 'whatsapp'],
      kind: 'invitation',
    });
  }

  it('shows no reach until the count is known', async () => {
    const held = counts();
    await reached(held);
    waiting();
    expect(shown()).toEqual([]);

    await held.answer('notInvited', matching('notInvited', ['g_ada', 'g_bisi']));
    await found();
    expect(shown()).toEqual(LINES);
  });

  it('shows no reach once the count fails, until Try again finds it', async () => {
    const held = counts();
    await reached(held);
    await held.answer('notInvited', unavailable);
    const again = await lost();
    expect(shown()).toEqual([]);

    fireEvent.click(again);
    await ms(1000);
    expect(shown()).toEqual([]);
    await held.answer('notInvited', matching('notInvited', ['g_ada', 'g_bisi']));
    await found();
    expect(shown()).toEqual(LINES);
  });

  it('shows no reach when the count is zero', async () => {
    const held = counts();
    await reached(held);
    await held.answer('notInvited', matching('notInvited', []));
    await nobody();
    expect(shown()).toEqual([]);
  });
});

describe('A scheduled edit while its guests are counted (sc-204243)', () => {
  it('saves the edits with the count lost', async () => {
    const held = counts();
    const sent = await EDIT.open(held);
    EDIT.type();
    await held.answer('coming', unavailable);
    await lost();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await vi.waitFor(() =>
      expect(sent.find(({ line }) => line.startsWith('PUT'))?.body).toEqual({
        subject: 'Dinner at eight',
        message: 'Dinner starts at seven',
      }),
    );
  });
});
