import { forgetCountdowns } from '@soirely/domain';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { cssRule, stylesheet } from '../../../test-styles.ts';
import { routes } from '../../index.tsx';

const SLOW = { timeout: 20000 };
const LOST_MS = 10_000;
const CHECK = 'POST /api/events/ev_1/messages/check';
const SEND = 'POST /api/events/ev_1/messages';
const FAILED = 'We could not check who this message can reach.';
const ONE_OF_FOUR = 'SMS reaches 1 of 4 · 3 in countries we can’t text';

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

const GUESTS = ['Ada Obi', 'Ryan Cole', 'Sade Okafor', 'Tola Ade'].map((name, index) => ({
  id: `g_${index}`,
  name,
  flag: null,
  email: index === 2 ? null : `g${index}@example.test`,
  language: 'en',
}));

type Flow = 'message' | 'invitation';
type Asked = {
  channels: string[];
  again?: boolean;
  follows?: string | null;
  audience?: string;
  guestIds?: string[];
  conditions?: { type: string }[];
};
type Reply = (asked: Asked) => Response | Promise<Response>;

/** The reach line above the draft asks the same endpoint, with neither of these. */
const fromCard = (asked: Asked) => 'follows' in asked || 'again' in asked;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });
}

/** Four guests: a text reaches Ada alone, and Sade has no email address. */
const fourGuests: Reply = ({ channels }) => {
  const email = channels.includes('email');
  const sms = channels.includes('sms');
  const closed = GUESTS.slice(1).map(({ id, name }) => ({
    guestId: id,
    name,
    reason: 'sms_destination_unavailable',
    country: 'US',
  }));
  const cant = closed.filter(({ name }) => !email || name === 'Sade Okafor');

  return json({
    people: 4,
    toldByEmail: email ? 3 : 0,
    cantBeTold: cant.map(({ guestId, name }) => ({
      guestId,
      name,
      reason: email ? 'no_address' : 'sms_destination_unavailable',
      reasons: [
        ...(email ? [{ channel: 'email', reason: 'no_address' }] : []),
        ...(sms ? [{ channel: 'sms', reason: 'sms_destination_unavailable', country: 'US' }] : []),
      ],
      smsOff: false,
    })),
    toldByTexts: sms ? 1 : 0,
    cantBeToldByTexts: sms ? closed : [],
    textsWaiting: sms ? 1 : 0,
    textsHeld: 0,
    toldByWhatsApp: 0,
    insteadOfTexts: 0,
    cantBeToldByWhatsApp: [],
    whatsAppWaiting: 0,
    whatsAppHeld: 0,
    peopleWaiting: sms ? 1 : 0,
    credits: { used: sms ? 2 : 0, after: 98 },
    alreadyInvited: [],
    alreadyInvitedChoice: false,
  });
};

const refused = (): Response =>
  json({ type: 'https://soirely.com/errors/unavailable', title: 'No.', status: 503 }, 503);

const unreachable = (): Response =>
  json(
    {
      type: 'https://soirely.com/errors/validation_failed',
      title: 'No.',
      status: 422,
      violations: [{ propertyPath: 'audience', message: 'No.', code: 'invitation_unreachable' }],
      count: 4,
      guests: GUESTS.map(({ id, name }) => ({
        guestId: id,
        name,
        reasons: [{ channel: 'sms', reason: 'sms_destination_unavailable', country: 'US' }],
      })),
    },
    422,
  );

/** The page open in `flow`; from `hold()` on, each of the card's checks waits for the test to answer it. */
function open(
  flow: Flow,
  answers: Reply = fourGuests,
  {
    arriving,
    guests = GUESTS,
    audiences = [],
  }: { arriving?: object; guests?: typeof GUESTS; audiences?: object[] } = {},
) {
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

  const lines: string[] = [];
  const held: { asked: Asked; reply: (answer: Response) => void }[] = [];
  const sends: ((answer: Response) => void)[] = [];
  let holding = false;

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    lines.push(line);
    switch (line) {
      case 'GET /api/events/ev_1':
        return json({ event: EVENT });
      case 'GET /api/events/ev_1/notices':
        return json({ items: [], guests: 0, name: null });
      case 'GET /api/events/ev_1/messages':
        return json({ messages: [] });
      case 'GET /api/events/ev_1/conversations':
        return json({ waiting: 0, notMatched: 0, conversations: [] });
      case 'GET /api/events/ev_1/messages/guests':
        return json({ guests });
      case 'GET /api/events/ev_1/messages/audiences':
        return json({ audiences, groups: [] });
      case 'POST /api/events/ev_1/messages/audience':
        return json({
          count: 4,
          conditions: [{ type: 'notInvited' }],
          guests: GUESTS.map(({ id, name }) => ({ id, name, email: true, mobile: true })),
        });
      case CHECK: {
        const asked = JSON.parse(String(init?.body)) as Asked;
        if (!holding || !fromCard(asked)) return answers(asked);

        return new Promise<Response>((reply) => held.push({ asked, reply }));
      }
      case SEND:
        return new Promise<Response>((reply) => sends.push(reply));
      default:
        return json(
          line.includes('/messages/preview/')
            ? { guest: { ...GUESTS[0], greetAs: null, languageFrom: 'organisation' }, notices: [] }
            : {},
        );
    }
  });
  render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: [
          {
            pathname: '/app/events/ev_1/messages',
            state: arriving ?? (flow === 'invitation' ? { invite: 'notInvited' } : null),
          },
        ],
      })}
    />,
  );

  return {
    lines,
    held,
    refuseSend: async () => {
      await vi.waitFor(() => expect(sends).toHaveLength(1));
      await act(async () => {
        sends.pop()?.(refused());
        await vi.advanceTimersByTimeAsync(0);
      });
    },
    hold: () => {
      holding = true;
    },
    /** Answers the oldest check asked for exactly these channels that still waits. */
    answer: async (channels: string[], reply: Reply = answers) => {
      const at = () => held.findIndex(({ asked }) => asked.channels.join() === channels.join());
      await vi.waitFor(() => expect(at()).toBeGreaterThanOrEqual(0));
      const [one] = held.splice(at(), 1);
      await act(async () => {
        one?.reply(await reply(one.asked));
        await vi.advanceTimersByTimeAsync(0);
      });
    },
  };
}

const card = () => screen.getByRole('alertdialog');
const heading = () => document.querySelector('[data-focus="check"]') as HTMLElement;
const chip = (name: string) => within(card()).getByRole('checkbox', { name });
const send = () => within(card()).getByRole('button', { name: /^Send(?: to .+)?$/u });
const changeIt = () => within(card()).getByRole('button', { name: 'Change it' });
const actions = (flow: Flow) =>
  flow === 'message' ? [send(), within(card()).getByRole('button', { name: 'Later…' })] : [send()];
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

function tick(name: string): void {
  chip(name).focus();
  fireEvent.click(chip(name));
}

/** The composer's words, then its check open on Email alone, answered; every later check is held. */
async function checked(flow: Flow, answers?: Reply) {
  const page = open(flow, answers);

  if (flow === 'message') {
    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    const box = await screen.findByRole('textbox', { name: 'Message' });
    box.textContent = 'Bring your ticket';
    fireEvent.input(box);
  } else {
    const box = await screen.findByRole('textbox', { name: /^Note for your guests/u });
    fireEvent.change(box, { target: { value: 'See you there' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));
  }
  fireEvent.click(await screen.findByRole('button', { name: 'Send' }));
  await screen.findByRole('alertdialog');
  await waitFor(() => expect(document.activeElement).toBe(heading()));
  page.hold();
  await pass(1000);

  return page;
}

function says(count: number): void {
  expect(heading().textContent).toBe(`Sending to ${count} people cannot be undone.`);
  expect(send().textContent).toBe(`Send to ${count} people`);
}

function saysNoNumber(): void {
  expect(heading().textContent).toBe('Sending cannot be undone.');
  expect(send().textContent).toBe('Send');
}

function knowsNothing(): void {
  const composer = card().closest('.mg-in')?.textContent ?? '';

  expect(composer).not.toMatch(/reaches|credits|09:00|can’t be|Email · |Soirely tells/u);
  expect(card().textContent).not.toMatch(/Ryan|Sade|Tola|See all/u);
}

function expectRefuses(flow: Flow, page: { lines: string[] }, why: string): void {
  for (const button of actions(flow)) {
    const reason = document.getElementById(button.getAttribute('aria-describedby') ?? '');

    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.hasAttribute('disabled')).toBe(false);
    expect(reason?.textContent).toContain(why);
    fireEvent.click(button);
  }
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(page.lines).not.toContain(SEND);
}

function expectReady(flow: Flow): void {
  for (const button of actions(flow)) {
    expect(button.getAttribute('aria-disabled')).toBe('false');
    expect(button.hasAttribute('aria-describedby')).toBe(false);
  }
  expect(within(card()).queryByText('Checking…')).toBeNull();
  expect(screen.queryByText(FAILED)).toBeNull();
}

const retry = () => within(card()).getByRole('button', { name: 'Try again' });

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

describe.each(['message', 'invitation'] as const)(
  'The send check of a new %s waits for its latest answer (sc-204340)',
  (flow) => {
    const reached = flow === 'message' ? 4 : 3;

    it(
      'hides what the last check said and refuses to send until this one answers',
      SLOW,
      async () => {
        const page = await checked(flow);

        says(reached);
        tick('SMS');
        expect(within(card()).getByText('Checking…').closest('[role="status"]')).not.toBeNull();
        expect(chip('SMS').getAttribute('aria-checked')).toBe('true');
        expect((chip('SMS') as HTMLButtonElement).disabled).toBe(false);
        expect(document.activeElement).toBe(chip('SMS'));
        says(4);
        knowsNothing();
        expectRefuses(flow, page, 'Checking…');

        await page.answer(['email', 'sms']);
        expect(within(card()).getByTestId('sms-reach').textContent).toBe(ONE_OF_FOUR);
        expect(card().textContent).toMatch(/09:00/u);
        says(reached);
        expectReady(flow);
        expect(document.activeElement).toBe(chip('SMS'));

        fireEvent.click(send());
        await waitFor(() => expect(page.lines.filter((line) => line === SEND)).toHaveLength(1));
      },
    );

    describe('takes only a press begun on the check it shows (sc-224181)', () => {
      const lift = () => {
        fireEvent.pointerUp(send());
        fireEvent.click(send(), { detail: 1 });
      };
      const heldBack = (page: { lines: string[] }) => {
        says(reached);
        expectReady(flow);
        expect(page.lines).not.toContain(SEND);
        expect(document.body.textContent).toContain(
          flow === 'message' ? 'Bring your ticket' : 'See you there',
        );
      };

      it(
        'sends nothing for one begun in the wait, then sends once on a fresh one',
        SLOW,
        async () => {
          const page = await checked(flow);
          tick('SMS');
          fireEvent.pointerDown(send());
          await page.answer(['email', 'sms']);
          lift();
          heldBack(page);

          fireEvent.pointerDown(send());
          lift();
          await waitFor(() => expect(page.lines.filter((line) => line === SEND)).toHaveLength(1));
        },
      );

      it('sends nothing for one begun on a check that reads the same', SLOW, async () => {
        const page = await checked(flow);
        fireEvent.pointerDown(send());
        tick('SMS');
        await page.answer(['email', 'sms']);
        lift();
        heldBack(page);
      });

      it('sends nothing for Space held across a check', SLOW, async () => {
        const page = await checked(flow);
        fireEvent.keyDown(send(), { key: ' ' });
        tick('SMS');
        await page.answer(['email', 'sms']);
        fireEvent.keyDown(send(), { key: ' ', repeat: true });
        fireEvent.keyUp(send(), { key: ' ' });
        fireEvent.click(send());
        heldBack(page);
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
        'sends once on the first screen reader click after %s and a new check (sc-225715)',
        SLOW,
        async (_how, abandon) => {
          const page = await checked(flow);
          abandon(send());
          tick('SMS');
          await page.answer(['email', 'sms']);
          heldBack(page);

          fireEvent.click(send());
          await waitFor(() => expect(page.lines.filter((line) => line === SEND)).toHaveLength(1));
        },
      );
    });

    it('puts one new status in the page for each check', SLOW, async () => {
      await checked(flow);
      tick('SMS');
      const first = within(card()).getByText('Checking…');

      tick('WhatsApp');
      expect(within(card()).getByText('Checking…')).not.toBe(first);
      expect(first.isConnected).toBe(false);
    });

    it.each([
      ['success', fourGuests],
      ['failure', refused],
    ])('ignores an earlier %s, before and after the latest answer', SLOW, async (_how, late) => {
      const page = await checked(flow);

      tick('SMS');
      tick('SMS');
      await page.answer(['email', 'sms'], late);
      says(4);
      knowsNothing();
      expectRefuses(flow, page, 'Checking…');
      await page.answer(['email']);
      says(reached);
      expectReady(flow);

      tick('SMS');
      tick('SMS');
      await page.answer(['email']);
      await page.answer(['email', 'sms'], late);
      says(reached);
      expectReady(flow);
      expect(screen.queryByTestId('sms-reach')).toBeNull();
    });

    it(
      'says a failed check could not be made, and tries again from the keyboard',
      SLOW,
      async () => {
        const page = await checked(flow);

        tick('SMS');
        await page.answer(['email', 'sms'], refused);
        expect(screen.getByRole('alert').textContent).toContain(FAILED);
        expect(document.activeElement).toBe(chip('SMS'));
        says(4);
        knowsNothing();
        expectRefuses(flow, page, FAILED);

        retry().focus();
        fireEvent.click(retry());
        expect(screen.queryByText(FAILED)).toBeNull();
        expect(within(card()).getByText('Checking…')).toBeTruthy();
        await waitFor(() => expect(document.activeElement).toBe(heading()));

        await page.answer(['email', 'sms'], refused);
        expect(retry()).toBeTruthy();
        expect(document.activeElement).toBe(heading());

        fireEvent.click(retry());
        await page.answer(['email', 'sms']);
        says(reached);
        expectReady(flow);
        expect(document.activeElement).toBe(heading());
        expect(document.body.textContent).toContain(
          flow === 'message' ? 'Bring your ticket' : 'See you there',
        );
      },
    );

    it('gives up after ten seconds, whatever answers late', SLOW, async () => {
      const page = await checked(flow);

      tick('SMS');
      await pass(LOST_MS - 500);
      expect(screen.queryByText(FAILED)).toBeNull();
      await pass(600);
      expectRefuses(flow, page, FAILED);
      await page.answer(['email', 'sms']);
      says(4);
      knowsNothing();
      expectRefuses(flow, page, FAILED);

      tick('SMS');
      expect(screen.queryByText(FAILED)).toBeNull();
      await page.answer(['email']);
      says(reached);
      expectReady(flow);
    });

    it('keeps the check when Send is pressed from the draft', SLOW, async () => {
      const page = await checked(flow);

      tick('SMS');
      const asked = page.lines.filter((line) => line === CHECK).length;
      fireEvent.keyDown(
        screen.getByRole('textbox', { name: flow === 'message' ? 'Message' : /^Note/u }),
        { key: 'Enter', ctrlKey: true },
      );
      expectRefuses(flow, page, 'Checking…');
      expect(page.lines.filter((line) => line === CHECK)).toHaveLength(asked);
    });

    it.each([
      [
        'es',
        'Comprobando…',
        'No se ha podido comprobar a quién puede llegar este mensaje.',
        'Reintentar',
      ],
      ['fr', 'Vérification…', 'Impossible de vérifier qui peut recevoir ce message.', 'Réessayer'],
      [
        'pt',
        'A verificar…',
        'Não foi possível verificar a quem pode chegar esta mensagem.',
        'Tentar novamente',
      ],
    ])('says so in %s', SLOW, async (locale, pending, failed, again) => {
      const page = await checked(flow);

      await act(() => i18next.changeLanguage(locale));
      tick('SMS');
      expect(within(card()).getByText(pending)).toBeTruthy();
      await page.answer(['email', 'sms'], refused);
      expect(within(card()).getByText(failed)).toBeTruthy();
      expect(within(card()).getByRole('button', { name: again })).toBeTruthy();
    });
  },
);

it(
  'names who cannot be texted while a new message is written, then in its check alone (sc-201616)',
  SLOW,
  async () => {
    open('message');
    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    const box = await screen.findByRole('textbox', { name: 'Message' });
    box.textContent = 'Bring your ticket';
    fireEvent.input(box);
    fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));

    const ryan = 'Ryan Cole · SMS unavailable (United States)';
    const reach = await screen.findByTestId('sms-reach');
    expect(reach.textContent).toBe(ONE_OF_FOUR);
    const named = reach.closest('.mg-sms-named') as HTMLElement;
    expect(within(named).getByText(ryan)).toBeTruthy();

    fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));
    await waitFor(() => expect(screen.queryByText(ryan)).toBeNull());
    fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));
    expect(await screen.findByText(ryan)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByRole('alertdialog');
    expect(within(named).queryByText(ryan)).toBeNull();
    expect(card().textContent).toContain('Ryan Cole');
  },
);

describe('A send check nobody can be reached in (sc-204340)', () => {
  it('still sends a message to everyone’s page', SLOW, async () => {
    const page = await checked('message');

    tick('SMS');
    tick('Email');
    await page.answer(['sms'], ({ channels }) => fourGuests({ channels }));
    says(4);
    expectReady('message');
  });

  it(
    'refuses an invitation where the host is, and asks again on the next channel',
    SLOW,
    async () => {
      const page = await checked('invitation');

      tick('SMS');
      tick('Email');
      await page.answer(['sms'], unreachable);
      expect(heading().textContent).toBe('The invitations cannot be sent yet.');
      expect(within(card()).queryByRole('button', { name: /^Send to/u })).toBeNull();
      expect(within(card()).getByRole('alert')).toBeTruthy();
      expect(document.activeElement).toBe(chip('Email'));

      tick('Email');
      says(4);
      expectRefuses('invitation', page, 'Checking…');
      await vi.waitFor(() => expect(page.held).toHaveLength(2));
      await page.answer(['email', 'sms']);
      says(4);
      await page.answer(['email', 'sms']);
      says(3);
    },
  );

  it('moves focus to the heading when the refusal takes Send away', SLOW, async () => {
    const page = await checked('invitation');

    tick('SMS');
    send().focus();
    await page.answer(['email', 'sms'], unreachable);
    await waitFor(() => expect(document.activeElement).toBe(heading()));
  });
});

describe('An invitation to guests of whom some are already invited (sc-204340)', () => {
  const everyone: Reply = ({ again }) =>
    json({
      people: again === true ? 101 : 14,
      toldByEmail: again === true ? 101 : 14,
      cantBeTold: [],
      toldByTexts: 0,
      cantBeToldByTexts: [],
      textsWaiting: 0,
      textsHeld: 0,
      toldByWhatsApp: 0,
      insteadOfTexts: 0,
      cantBeToldByWhatsApp: [],
      whatsAppWaiting: 0,
      whatsAppHeld: 0,
      peopleWaiting: 0,
      credits: { used: 0, after: 100 },
      alreadyInvited: Array.from({ length: 87 }, (_, index) => ({
        guestId: `i_${index}`,
        name: `Guest ${index}`,
        how: 'inPerson',
        by: 'Folake Adeyemi',
        at: '2030-11-01T10:00:00+01:00',
      })),
      alreadyInvitedChoice: true,
    });

  it('counts them only with Send again, whether or not the check has answered', SLOW, async () => {
    const page = await checked('invitation', everyone);

    says(14);
    tick('SMS');
    says(14);
    await page.answer(['email', 'sms'], refused);
    says(14);
    expect(within(card()).getByText('87 already have their invitation')).toBeTruthy();

    fireEvent.click(within(card()).getByRole('radio', { name: 'Send again' }));
    says(101);
    await vi.waitFor(() => expect(page.held.at(-1)?.asked.again).toBe(true));
    await pass(LOST_MS);
    says(101);
    fireEvent.click(retry());
    await vi.waitFor(() => expect(page.held).toHaveLength(2));
    await page.answer(['email', 'sms']);
    expectRefuses('invitation', page, 'Checking…');
    await page.answer(['email', 'sms']);
    says(101);
    expectReady('invitation');

    fireEvent.click(within(card()).getByRole('radio', { name: 'Leave them out' }));
    says(14);
    await page.answer(['email', 'sms']);
    says(14);
    expectReady('invitation');
  });

  it('drops the list and the choice when To changes', SLOW, async () => {
    const page = await checked('invitation', everyone);

    fireEvent.click(within(card()).getByRole('radio', { name: 'Send again' }));
    await page.answer(['email']);
    says(101);
    fireEvent.click(within(card()).getByRole('button', { name: 'See all 87' }));
    expect(within(card()).getAllByRole('listitem')).toHaveLength(87);

    await changeTo(/^Coming/u);
    saysNoNumber();
    expect(within(card()).queryByRole('radio')).toBeNull();
    expect(card().textContent).not.toMatch(/already have|Guest \d/u);
    await vi.waitFor(() => expect(page.held.at(-1)?.asked.again).toBe(false));

    await page.answer(['email'], refused);
    saysNoNumber();
    expect(card().textContent).not.toContain('already have');
    fireEvent.click(retry());
    await page.answer(['email']);
    says(14);
    expect(
      (within(card()).getByRole('radio', { name: 'Leave them out' }) as HTMLInputElement).checked,
    ).toBe(true);
    expectReady('invitation');
  });

  it('refuses when nobody new can be reached', SLOW, async () => {
    const page = await checked('invitation', everyone);

    await changeTo(/^Coming/u);
    await page.answer(['email'], unreachable);
    expect(heading().textContent).toBe('The invitations cannot be sent yet.');
    expect(within(card()).queryByRole('button', { name: /^Send/u })).toBeNull();
  });

  it('keeps See all open, with the failure as Send’s reason', SLOW, async () => {
    const page = await checked('invitation', everyone);

    tick('SMS');
    await page.answer(['email', 'sms'], refused);
    fireEvent.click(within(card()).getByRole('button', { name: 'See all 87' }));
    expect(within(card()).getAllByRole('listitem')).toHaveLength(87);
    expectRefuses('invitation', page, FAILED);

    fireEvent.click(retry());
    await page.answer(['email', 'sms']);
    expect(within(card()).getAllByRole('listitem')).toHaveLength(87);
    says(14);
  });
});

const openTo = () =>
  fireEvent.click(document.querySelector('[data-focus="to-chip"]') as HTMLElement);

async function pickTo(name: RegExp): Promise<void> {
  openTo();
  fireEvent.click(await screen.findByRole('radio', { name }));
}

/** Picks and closes To, so that any dialog still open is one a send or Later… opened. */
async function changeTo(name: RegExp): Promise<void> {
  await pickTo(name);
  openTo();
}

describe('A send check whose guests change (sc-204340)', () => {
  /** What the card says of a To of `people`, told apart from the four it was for before. */
  const reaching =
    (people: number): Reply =>
    async (asked) => {
      const answer = (await (await fourGuests({ channels: asked.channels })).json()) as object;

      return json({ ...answer, people, toldByEmail: people, cantBeTold: [] });
    };

  it('closes when To is left with nobody', SLOW, async () => {
    const page = await checked('message');

    tick('SMS');
    await pickTo(/^Choose guests/u);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await page.answer(['email', 'sms']);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(page.lines).not.toContain(SEND);
  });

  it(
    'asks again for the guests a message goes to now, and ignores the earlier answer',
    SLOW,
    async () => {
      const page = open('message');

      fireEvent.click(await screen.findByRole('button', { name: 'New' }));
      const box = await screen.findByRole('textbox', { name: 'Message' });
      box.textContent = 'Bring your ticket';
      fireEvent.input(box);
      await pickTo(/^Choose guests/u);
      for (const { name } of GUESTS) fireEvent.click(await screen.findByRole('checkbox', { name }));
      openTo();
      fireEvent.click(await screen.findByRole('button', { name: 'Send' }));
      await screen.findByRole('alertdialog');
      page.hold();

      tick('SMS');
      await vi.waitFor(() => expect(page.held).toHaveLength(1));
      fireEvent.click(screen.getByRole('button', { name: 'Remove Tola Ade' }));
      await vi.waitFor(() => expect(page.held).toHaveLength(2));
      expect(page.held.map(({ asked }) => asked.guestIds)).toEqual([
        ['g_0', 'g_1', 'g_2', 'g_3'],
        ['g_0', 'g_1', 'g_2'],
      ]);
      says(3);
      await page.answer(['email', 'sms'], reaching(4));
      says(3);
      expectRefuses('message', page, 'Checking…');
      await page.answer(['email', 'sms'], reaching(3));
      says(3);
      expectReady('message');
      expect(card().textContent).toContain('Email · 3');
    },
  );

  it(
    'asks again for the guests an invitation goes to now, and ignores the earlier answer',
    SLOW,
    async () => {
      const page = await checked('invitation');

      tick('SMS');
      await vi.waitFor(() => expect(page.held).toHaveLength(1));
      await changeTo(/^All guests/u);
      saysNoNumber();
      await vi.waitFor(() => expect(page.held).toHaveLength(2));
      expect(page.held.map(({ asked }) => asked.audience)).toEqual(['conditions', 'all']);
      await page.answer(['email', 'sms'], reaching(4));
      saysNoNumber();
      expectRefuses('invitation', page, 'Checking…');
      await page.answer(['email', 'sms'], reaching(7));
      says(7);
      expectReady('invitation');
    },
  );

  it('asks nothing again when the same guests are chosen in another order', SLOW, async () => {
    const audience = (id: string, conditions: { type: string }[]) => ({
      id,
      name: id,
      conditions,
      version: 1,
    });
    const page = open('message', fourGuests, {
      audiences: [
        audience('First', [{ type: 'coming' }, { type: 'notInvited' }]),
        audience('Second', [{ type: 'notInvited' }, { type: 'coming' }]),
      ],
    });

    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    const box = await screen.findByRole('textbox', { name: 'Message' });
    box.textContent = 'Bring your ticket';
    fireEvent.input(box);
    await changeTo(/^First/u);
    fireEvent.click(await screen.findByRole('button', { name: 'Send' }));
    await screen.findByRole('alertdialog');
    await waitFor(() => expect(send().getAttribute('aria-disabled')).toBe('false'));
    page.hold();
    await changeTo(/^Second/u);
    await pass(500);
    expect(page.held).toHaveLength(0);
    expectReady('message');
  });

  describe.each(['message', 'invitation'] as const)('of a new %s', (flow) => {
    const kept = flow === 'message' ? 'Bring your ticket' : 'See you there';
    /** Once To itself is counted, a message says so; only the check's answer counts an invitation. */
    const saysWhatToKnows = () => (flow === 'message' ? says(4) : saysNoNumber());

    it.each([
      ['answered', async () => {}],
      ['held', async () => tick('SMS')],
      [
        'failed',
        async (page: Awaited<ReturnType<typeof checked>>) => {
          tick('SMS');
          await page.answer(['email', 'sms'], refused);
        },
      ],
      [
        'timed out',
        async () => {
          tick('SMS');
          await pass(LOST_MS + 100);
        },
      ],
    ])('stays open and asks for the new guests once %s', SLOW, async (_state, arrive) => {
      const page = await checked(flow);
      await arrive(page);
      const { channels } = page.held.at(-1)?.asked ?? { channels: ['email'] };
      const ticked = chip('SMS').getAttribute('aria-checked') === 'true';

      await changeTo(/^Coming/u);
      saysNoNumber();
      knowsNothing();
      expect(screen.queryByText(FAILED)).toBeNull();
      expect(screen.queryByText('Loading the numbers')).toBeNull();
      expectRefuses(flow, page, 'Checking…');

      await vi.waitFor(() =>
        expect(page.held.at(-1)?.asked).toMatchObject({
          conditions: [{ type: 'coming' }],
          channels: ticked ? ['email', 'sms'] : ['email'],
        }),
      );
      await pass(500);
      saysWhatToKnows();
      expectRefuses(flow, page, 'Checking…');

      while (page.held.length > 1) {
        await page.answer(channels, reaching(9));
        saysWhatToKnows();
        expectRefuses(flow, page, 'Checking…');
      }
      await page.answer(ticked ? ['email', 'sms'] : ['email'], reaching(3));
      says(3);
      expectReady(flow);
    });

    it('fails, times out and tries again for the new guests', SLOW, async () => {
      const page = await checked(flow);

      await changeTo(/^Coming/u);
      await page.answer(['email'], refused);
      expectRefuses(flow, page, FAILED);
      knowsNothing();
      await pass(500);
      saysWhatToKnows();

      retry().focus();
      fireEvent.click(retry());
      await waitFor(() => expect(document.activeElement).toBe(heading()));
      saysWhatToKnows();
      expectRefuses(flow, page, 'Checking…');
      await pass(LOST_MS + 100);
      expectRefuses(flow, page, FAILED);
      await page.answer(['email'], reaching(9));
      saysWhatToKnows();
      expectRefuses(flow, page, FAILED);

      fireEvent.click(retry());
      await vi.waitFor(() =>
        expect(page.held.at(-1)?.asked.conditions).toEqual([{ type: 'coming' }]),
      );
      await page.answer(['email'], reaching(3));
      says(3);
      expectReady(flow);
      expect(document.activeElement).toBe(heading());
      expect(document.body.innerHTML).toContain(kept);
    });

    it('gives up ten seconds after To changes', SLOW, async () => {
      const page = await checked(flow);

      await changeTo(/^Coming/u);
      await pass(LOST_MS - 500);
      expectRefuses(flow, page, 'Checking…');
      await pass(600);
      expectRefuses(flow, page, FAILED);
      saysWhatToKnows();
    });

    it('closes and keeps the words when To is left with nobody', SLOW, async () => {
      const page = await checked(flow);

      tick('SMS');
      await changeTo(/^Coming/u);
      await pickTo(/^Choose guests/u);
      expect(screen.queryByRole('alertdialog')).toBeNull();
      await page.answer(['email', 'sms']);
      await page.answer(['email', 'sms']);
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(document.body.innerHTML).toContain(kept);
      expect(page.lines).not.toContain(SEND);
    });

    it.each([
      ['es', 'El envío no se puede deshacer.', 'Enviar'],
      ['fr', 'L’envoi ne pourra pas être annulé.', 'Envoyer'],
      ['pt', 'O envio não pode ser anulado.', 'Enviar'],
    ])('says it without a number in %s', SLOW, async (locale, undone, action) => {
      await checked(flow);
      await changeTo(/^Coming/u);
      await act(() => i18next.changeLanguage(locale));
      expect(heading().textContent).toBe(undone);
      expect(within(card()).getByRole('button', { name: action })).toBeTruthy();
    });
  });
});

describe('To while a send is on its way (sc-204340)', () => {
  const eight = Array.from({ length: 8 }, (_, index) => ({
    ...GUESTS[0]!,
    id: `g_${index}`,
    name: `Guest ${index}`,
  }));
  const ids = eight.map(({ id }) => id);

  it.each(['message', 'invitation'] as const)(
    'cannot be changed on a new %s until Soirely answers',
    SLOW,
    async (flow) => {
      const page = open(flow, fourGuests, {
        guests: eight,
        arriving:
          flow === 'message'
            ? { write: 'chosen', ids, leftOut: { replied: 1, notInvited: 0 } }
            : { invite: 'chosen', ids },
      });
      const remove = await screen.findByRole('button', { name: 'Remove Guest 0' });

      if (flow === 'message') {
        const box = screen.getByRole('textbox', { name: 'Message' });
        box.textContent = 'Bring your ticket';
        fireEvent.input(box);
      }
      fireEvent.click(await screen.findByRole('button', { name: 'Send' }));
      await screen.findByRole('alertdialog');
      await waitFor(() => expect(send().getAttribute('aria-disabled')).toBe('false'));

      const to = document.querySelector<HTMLElement>('[data-focus="to-chip"]')!;
      const controls = [
        to,
        remove,
        document.querySelector<HTMLElement>('.mgc-more')!,
        ...(flow === 'message'
          ? [document.querySelector<HTMLElement>('[data-focus="left-out"]')!]
          : []),
      ];

      openTo();
      expect(screen.getByRole('dialog', { name: 'To' })).toBeTruthy();
      fireEvent.click(send());
      expect(screen.queryByRole('dialog', { name: 'To' })).toBeNull();
      const asked = page.lines.filter((line) => line === CHECK).length;

      for (const control of controls) {
        expect(control.getAttribute('aria-disabled')).toBe('true');
        expect(control.hasAttribute('disabled')).toBe(false);
        control.focus();
        expect(document.activeElement).toBe(control);
        fireEvent.click(control);
      }
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByRole('button', { name: 'Remove Guest 0' })).toBe(remove);
      expect(page.lines.filter((line) => line === CHECK)).toHaveLength(asked);

      await vi.waitFor(() => expect(page.lines).toContain(SEND));
      expect(changeIt().getAttribute('aria-disabled')).toBe('true');
      expect(changeIt().hasAttribute('disabled')).toBe(false);
      fireEvent.click(changeIt());
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(card()).toBeTruthy();
      expect(to.getAttribute('aria-disabled')).toBe('true');
      await pass(500);
      expect(page.lines.filter((line) => line === SEND)).toHaveLength(1);

      await page.refuseSend();
      for (const control of controls) expect(control.getAttribute('aria-disabled')).toBe('false');
      fireEvent.click(remove);
      expect(screen.queryByRole('button', { name: 'Remove Guest 0' })).toBeNull();
      if (flow === 'message')
        await vi.waitFor(() =>
          expect(page.lines.filter((line) => line === CHECK).length).toBeGreaterThan(asked),
        );

      for (const leave of [
        () => fireEvent.click(changeIt()),
        () => fireEvent.keyDown(document.body, { key: 'Escape' }),
      ]) {
        if (screen.queryByRole('alertdialog') == null)
          fireEvent.click(screen.getByRole('button', { name: 'Send' }));
        await screen.findByRole('alertdialog');
        expect(changeIt().getAttribute('aria-disabled')).toBe('false');
        leave();
        expect(screen.queryByRole('alertdialog')).toBeNull();
      }
    },
  );
});

describe('See all in a send check (sc-204340)', () => {
  const seeAll = (name: RegExp) => within(card()).getByRole('button', { name });

  it('names the list a refused invitation opens, and puts the focus on it', SLOW, async () => {
    const page = await checked('invitation');

    tick('SMS');
    tick('Email');
    await page.answer(['sms'], unreachable);
    seeAll(/^See all 4/u).focus();
    fireEvent.click(seeAll(/^See all 4/u));
    const head = within(card()).getByText('4 can’t be reached');
    await waitFor(() => expect(document.activeElement).toBe(head));
    expect(within(card()).getAllByRole('listitem')).toHaveLength(4);
  });

  it('keeps the status in the page for the check asked from the composer', SLOW, async () => {
    const page = await checked('message');

    tick('SMS');
    tick('Email');
    await page.answer(['sms']);
    fireEvent.click(seeAll(/^See all/u));
    const status = card().querySelector('.mg-recheck [role="status"]');
    expect(status?.textContent).toBe('');

    fireEvent.click(screen.getByRole('checkbox', { name: 'Email' }));
    expect(card().querySelector('.mg-recheck [role="status"]')).toBe(status);
    expect(status?.textContent).toContain('Checking…');
  });
});

it(
  'lists who can’t be reached before how far SMS reaches, as the demo does (sc-204340)',
  SLOW,
  async () => {
    const page = await checked('invitation');

    tick('SMS');
    await page.answer(['email', 'sms']);
    const cant = within(card()).getByText('1 can’t be reached');
    expect(
      cant.compareDocumentPosition(within(card()).getByTestId('sms-reach')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  },
);

it('lets the top of a tall check be scrolled to (sc-204340)', () => {
  const css = stylesheet(import.meta.dirname, 'messages.css');

  expect(cssRule('.mg-compose-body', css)).not.toContain('flex-end');
  expect(cssRule('.mg-compose-body:not(.is-top) > :first-child', css)).toContain(
    'margin-top: auto',
  );
});
