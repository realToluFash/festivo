import { forgetCountdowns } from '@soirely/domain';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { cssRule, mediaBlock, stylesheet } from '../../../test-styles.ts';
import { routes } from '../../index.tsx';

const FAILED = 'We could not check who this message can reach.';
const WORDS = 'Gates open at six';
const SEND = 'Send to 4 people';
const LOST_MS = 10_000;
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
const FIRST = {
  id: 'm_1',
  kind: 'message',
  subject: null,
  firstLine: 'Dinner starts at seven',
  message: 'Dinner starts at seven',
  audience: 'all',
  guestIds: [],
  channels: ['email'],
  sentBy: 'Folake Adeyemi',
  sentAt: '2026-11-10T19:42:00+01:00',
  reached: 4,
  people: 4,
  sending: false,
  state: 'sent',
  goes: 'countdown',
  follows: null,
  deliveries: [],
};

const abroad = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    guestId: `g_${index}`,
    name: `Guest ${index}`,
    reason: 'sms_destination_unavailable',
    country: 'US',
  }));
const EMAIL = {
  people: 4,
  toldByEmail: 3,
  cantBeTold: [
    {
      guestId: 'g_ada',
      name: 'Ada Obi',
      reason: 'no_address',
      reasons: [{ channel: 'email', reason: 'no_address' }],
      smsOff: true,
    },
  ],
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
  credits: null,
};
const MIXED = {
  ...EMAIL,
  cantBeTold: [],
  toldByTexts: 1,
  cantBeToldByTexts: abroad(3),
  textsWaiting: 1,
  peopleWaiting: 1,
  credits: { used: 2, after: 40 },
  rates: 'mixed',
};
const SHORT = {
  ...MIXED,
  toldByTexts: 3,
  cantBeToldByTexts: abroad(1),
  textsHeld: 2,
};
const NONE = {
  ...EMAIL,
  toldByEmail: 0,
  cantBeTold: abroad(4).map((guest) => ({
    ...guest,
    reasons: [{ channel: 'sms', reason: guest.reason, country: guest.country }],
    smsOff: false,
  })),
  cantBeToldByTexts: abroad(4),
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });
const down = () => json({ type: 'about:blank', title: 'No.', status: 503 }, 503);
const followUp = (sent: Record<string, unknown> | undefined) => ({
  ...FIRST,
  id: 'm_2',
  firstLine: WORDS,
  message: WORDS,
  sentAt: new Date().toISOString(),
  reached: 0,
  follows: 'm_1',
  goes: sent?.goes,
  goesAt: sent?.at ?? null,
  state: sent?.goes === 'later' ? 'scheduled' : 'countdown',
  sendsAt: sent?.goes === 'later' ? null : new Date(Date.now() + 10_000).toISOString(),
});
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

/** A follow-up open on its answered email-only check; every later check is held until the test answers it. */
async function onCheck() {
  const organisation = membership();
  const checks: { channels: string[]; follows: string; answer: (with_: Response) => void }[] = [];
  const sends: Record<string, unknown>[] = [];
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
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    switch (`${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`) {
      case 'GET /api/events/ev_1':
        return json({ event: EVENT });
      case 'GET /api/events/ev_1/notices':
        return json({ items: [], guests: 0, name: null });
      case 'GET /api/events/ev_1/messages':
        return json({
          messages: [
            ...(sends.length > 0 ? [{ ...followUp(sends[0]), deliveries: 0 }] : []),
            { ...FIRST, deliveries: 0 },
          ],
        });
      case 'GET /api/events/ev_1/messages/m_2':
        return json({ message: followUp(sends[0]) });
      case 'GET /api/events/ev_1/messages/m_1':
        return json({ message: FIRST });
      case 'GET /api/events/ev_1/conversations':
        return json({ waiting: 0, notMatched: 0, conversations: [] });
      case 'GET /api/events/ev_1/messages/guests':
        return json({ guests: [] });
      case 'GET /api/events/ev_1/messages/audiences':
        return json({ audiences: [], groups: [] });
      case 'POST /api/events/ev_1/messages/check':
        return new Promise<Response>((answer) => {
          checks.push({ ...JSON.parse(String(init?.body)), answer });
        });
      case 'POST /api/events/ev_1/messages':
        sends.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return json({ id: 'm_2', queued: {}, notSent: {}, goesAt: null }, 202);
      case 'DELETE /api/events/ev_1/messages/m_2/countdown':
        return new Response(null, { status: 204 });
      default:
        return json({});
    }
  });
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1/messages'] })}
    />,
  );
  fireEvent.click(await screen.findByRole('button', { name: /^Dinner starts at seven/ }));
  fireEvent.change(await screen.findByRole('textbox', { name: 'Write a follow-up' }), {
    target: { value: 'G' },
  });
  const box = await screen.findByRole('textbox', { name: 'Message' });
  box.textContent = WORDS;
  fireEvent.input(box);
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));

  const answer = async (at: number, with_: Response) => {
    await waitFor(() => expect(checks.length).toBeGreaterThan(at));
    await act(async () => {
      checks[at]?.answer(with_);
      await Promise.resolve();
    });
    await pass(20);
  };
  await answer(0, json(EMAIL));
  const check = await screen.findByRole('alertdialog');
  await waitFor(() => expect(document.activeElement).toBe(heading()));

  return { check, checks, sends, answer };
}

const heading = () => document.querySelector('[data-focus="check"]');
const chip = (name: string) =>
  within(screen.getByRole('alertdialog')).getByRole('checkbox', { name });
const buttons = () =>
  ['go', 'later'].map(
    (key) => document.querySelector(`.mg-check [data-focus="${key}"]`) as HTMLElement,
  );

function tick(name: string): void {
  chip(name).focus();
  fireEvent.click(chip(name));
}

function expectNothingKnown(check: HTMLElement): void {
  expect(check.textContent).not.toMatch(
    /reaches|credits|wait|can’t be told|Ada Obi|Guest \d|Email · |SMS · |Soirely tells|SMS is off/u,
  );
  expect(within(check).queryByRole('button', { name: /^See all|without/u })).toBeNull();
}

/** Both stay in place, say why, and do nothing. */
function expectHeld(check: HTMLElement, why: string): void {
  expectNothingKnown(check);
  for (const button of buttons()) {
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(
      document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent,
    ).toContain(why);
    fireEvent.click(button);
  }
  expect(screen.getByRole('alertdialog')).toBe(check);
  expect(screen.queryByRole('dialog', { name: 'When it goes' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
}

function expectMixed(check: HTMLElement): void {
  expect(check.textContent).toContain('SMS reaches 1 of 4 · 3 in countries we can’t text');
  expect(check.textContent).toContain('Guest 0 · SMS unavailable (United States)');
  expect(check.textContent).toMatch(/2 credits/u);
  expect(check.textContent).toMatch(/until 09:00/u);
  expect(within(check).queryByText('Checking…')).toBeNull();
  for (const button of buttons()) {
    expect(button.getAttribute('aria-disabled')).toBe('false');
    expect(button.getAttribute('aria-describedby')).toBeNull();
  }
}

describe('A follow-up’s send check while its channels change (sc-204301)', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
      shouldAdvanceTime: true,
    });
  });

  afterEach(async () => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
    forgetCountdowns();
    await i18next.changeLanguage('en');
  });

  it('hides what the last check said, and holds Send and Later…, until this one answers', async () => {
    const { check, checks, sends, answer } = await onCheck();
    expect(check.textContent).toContain('Ada Obi');

    tick('SMS');
    expect(chip('SMS').getAttribute('aria-checked')).toBe('true');
    expect(within(check).getByText('Checking…').closest('[role="status"]')).not.toBeNull();
    expect(document.activeElement).toBe(chip('SMS'));
    expect(buttons()[0]?.textContent).toBe(SEND);
    expectHeld(check, 'Checking…');
    await waitFor(() => expect(checks).toHaveLength(2));
    expect(checks[1]).toMatchObject({ channels: ['email', 'sms'], follows: 'm_1' });

    await answer(1, json(MIXED));
    expectMixed(check);
    expect(document.activeElement).toBe(chip('SMS'));
    await pass(LOST_MS);
    expectMixed(check);
    expect(sends).toEqual([]);
  });

  it('hides the credits, the wait and Send without SMS while the channels are checked again', async () => {
    const { check, sends, answer } = await onCheck();
    tick('SMS');
    await answer(1, json(SHORT));
    expect(check.querySelector('.mg-credits')?.textContent).toMatch(/2 credits/u);
    expect(check.querySelector('.mg-sms-wait')?.textContent).toMatch(/until 09:00/u);
    expect(within(check).getByRole('button', { name: 'Send without SMS' })).toBeTruthy();
    expect(within(check).getByRole('link', { name: 'Add credits' })).toBeTruthy();

    const expectGone = () => {
      expect(check.querySelector('.mg-credits, .mg-sms-wait, .mg-waits-past')).toBeNull();
      expect(within(check).queryByRole('link', { name: 'Add credits' })).toBeNull();
    };
    tick('WhatsApp');
    expectGone();
    expectHeld(check, 'Checking…');
    await answer(2, down());
    expectGone();
    expectHeld(check, FAILED);
    expect(sends).toEqual([]);
  });

  it.each([{ ctrlKey: true }, { metaKey: true }])(
    'keeps a pending or lost check when the draft is sent with %o and Enter',
    async (held) => {
      const { check, checks, sends, answer } = await onCheck();
      const press = async () => {
        const box = screen.getByRole('textbox', { name: 'Message' });
        box.focus();
        fireEvent.keyDown(box, { key: 'Enter', ...held });
        await waitFor(() => expect(document.activeElement).toBe(heading()));
      };
      tick('SMS');
      await waitFor(() => expect(checks).toHaveLength(2));
      await press();
      expectHeld(check, 'Checking…');

      await pass(LOST_MS);
      expectHeld(check, FAILED);
      await press();
      expectHeld(check, FAILED);
      expect(checks).toHaveLength(2);

      fireEvent.click(within(check).getByRole('button', { name: 'Try again' }));
      await answer(2, json(MIXED));
      expectMixed(check);
      expect(sends).toEqual([]);
    },
  );

  it('gives a slow check the whole ten seconds', async () => {
    const { check, answer } = await onCheck();
    tick('SMS');
    await pass(LOST_MS - 1_000);
    expect(within(check).queryByRole('alert')).toBeNull();
    expectHeld(check, 'Checking…');
    await answer(1, json(MIXED));
    expectMixed(check);
  });

  it('keeps whatever has the focus clear of the edge of whatever scrolls', () => {
    const sheet = stylesheet(import.meta.dirname, 'messages.css');
    const controls = '.mg-check :is(a, button, input, [tabindex])';
    const pane = ':is(.mg-stream, .mg-compose-body, .mg-reached-body):has(.mg-check)';
    const narrow = mediaBlock('(width <= 40rem)', sheet.slice(sheet.indexOf(pane)));
    const margin = 'scroll-margin-block: var(--spaceLg);';

    expect(cssRule(pane, sheet)).toContain('scroll-padding-block: var(--spaceLg);');
    expect(cssRule(`.mg-in > ${controls}`, sheet)).toContain(margin);
    expect(cssRule(controls, narrow)).toContain(margin);
  });

  it('announces each check once, from a status already in the page', async () => {
    const { check } = await onCheck();
    const region = check.querySelector('.mg-recheck [role="status"]');
    expect(region?.textContent).toBe('');

    tick('SMS');
    const first = within(check).getByText('Checking…');
    expect(region?.contains(first)).toBe(true);
    tick('WhatsApp');
    const second = within(check).getByText('Checking…');
    expect(second).not.toBe(first);
    expect(region?.contains(second)).toBe(true);
  });

  it('says a confirmed zero with each reason, and still sends', async () => {
    const { check, sends, answer } = await onCheck();
    tick('SMS');
    tick('Email');
    await answer(2, json(NONE));

    expect(check.textContent).toContain('SMS reaches 0 of 4 · 4 in countries we can’t text');
    expect(check.textContent).toContain('Guest 0 · SMS unavailable (United States)');
    fireEvent.click(screen.getByRole('button', { name: SEND }));
    await waitFor(() => expect(sends).toHaveLength(1));
    expect(sends[0]).toMatchObject({ channels: ['sms'], follows: 'm_1' });
  });

  it.each([
    ['success', () => json(MIXED)],
    ['failure', down],
  ])('ignores an earlier %s, before and after the latest answers', async (_how, late) => {
    const { check, answer } = await onCheck();
    tick('SMS');
    tick('WhatsApp');
    tick('WhatsApp');
    tick('SMS');
    await answer(1, late());
    expect(within(check).queryByRole('alert')).toBeNull();
    expectHeld(check, 'Checking…');

    await answer(4, json(EMAIL));
    const said = check.textContent;
    expect(said).toContain('Ada Obi');
    await answer(2, late());
    expect(check.textContent).toBe(said);
    expect(buttons()[0]?.getAttribute('aria-disabled')).toBe('false');
  });

  it.each([
    [
      'fails',
      async (answer: (at: number, with_: Response) => Promise<void>, at: number) =>
        answer(at, down()),
    ],
    ['never comes', async () => pass(LOST_MS)],
  ])('offers Try again when the check %s, keeping the draft and the focus', async (_how, lose) => {
    const { check, checks, sends, answer } = await onCheck();
    tick('SMS');
    await waitFor(() => expect(checks).toHaveLength(2));
    await lose(answer, 1);

    for (const at of [2, 3]) {
      expect(within(check).getByRole('alert').textContent).toContain(FAILED);
      expect(within(check).queryByText('Checking…')).toBeNull();
      expect(document.activeElement).toBe(at === 2 ? chip('SMS') : heading());
      expectHeld(check, FAILED);

      const again = within(check).getByRole('button', { name: 'Try again' });
      again.focus();
      fireEvent.click(again);
      expect(within(check).queryByRole('alert')).toBeNull();
      expectHeld(check, 'Checking…');
      await waitFor(() => expect(document.activeElement).toBe(heading()));
      await waitFor(() => expect(checks).toHaveLength(at + 1));
      expect(checks[at]).toMatchObject({ channels: ['email', 'sms'], follows: 'm_1' });
      if (at === 2) await lose(answer, at);
    }

    await answer(3, json(MIXED));
    expectMixed(check);
    expect(document.activeElement).toBe(heading());
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(WORDS);
    expect(sends).toEqual([]);
  });

  it.each([
    ['success', () => json(MIXED)],
    ['failure', down],
  ])('ignores the timed-out check’s own late %s', async (_how, late) => {
    const { check, answer } = await onCheck();
    tick('SMS');
    await pass(LOST_MS);
    await answer(1, late());
    expect(within(check).getByRole('alert').textContent).toContain(FAILED);
    expectHeld(check, FAILED);
  });

  it('checks again when the channels change after a lost check', async () => {
    const { check, answer } = await onCheck();
    tick('SMS');
    await answer(1, down());
    tick('SMS');
    expect(within(check).queryByRole('alert')).toBeNull();
    expectHeld(check, 'Checking…');
    await answer(2, json(EMAIL));
    expect(check.textContent).toContain('Ada Obi');
  });

  it('sends once after a mixed check, and Cancel gives the draft back', async () => {
    const { sends, answer } = await onCheck();
    tick('SMS');
    await answer(1, json(MIXED));
    fireEvent.click(screen.getByRole('button', { name: SEND }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(WORDS),
    );
    expect(sends).toHaveLength(1);
    expect(sends[0]).toMatchObject({ channels: ['email', 'sms'], rates: 'mixed' });
  });

  it('schedules once from Later… after a mixed check', async () => {
    const { sends, answer } = await onCheck();
    tick('SMS');
    await answer(1, json(MIXED));
    fireEvent.click(screen.getByRole('button', { name: 'Later…' }));
    const when = await screen.findByRole('dialog', { name: 'When it goes' });
    fireEvent.click(within(when).getByRole('button', { name: 'Schedule' }));
    await waitFor(() => expect(sends).toHaveLength(1));
    expect(sends[0]).toMatchObject({ goes: 'later', channels: ['email', 'sms'] });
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
  ])('says both in %s', async (locale, checking, failed, again) => {
    const { check, answer } = await onCheck();
    await act(() => i18next.changeLanguage(locale));
    tick('SMS');
    expect(within(check).getByText(checking)).toBeTruthy();
    await answer(1, down());
    expect(within(check).getByRole('alert').textContent).toContain(failed);
    expect(within(check).getByRole('button', { name: again })).toBeTruthy();
  });
});
