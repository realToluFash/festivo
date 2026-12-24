import type { Composed } from '@soirely/api-client';
import { forgetCountdowns } from '@soirely/domain';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';
import { sharedDraftNow } from './messageDraftStore.ts';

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

const FAILED = 'We could not count the guests for this audience.';
const NOBODY = 'No guests chosen yet, so there is nobody to preview it as.';
const REFUSED = 'Nobody matches these conditions, so there is no one to send it to.';
const LOST_MS = 10_000;

const GUESTS = [
  { id: 'g_ada', name: 'Ada Obi', flag: null, email: 'ada@example.test', language: 'en' },
  { id: 'g_bisi', name: 'Bisi Ade', flag: null, email: 'bisi@example.test', language: 'en' },
];

const DRAFTED: Composed = {
  who: { kind: 'conditions', conditions: [{ type: 'notReplied' }], pick: 'notReplied' },
  subject: 'Can you still make it?',
  message: 'Would you let us know?',
};

type Kind = 'coming' | 'notReplied';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });
}

function matching(kind: Kind, id: string | null): Response {
  const guest = GUESTS.find((one) => one.id === id);

  return json({
    count: guest == null ? 0 : 1,
    conditions: [{ type: kind }],
    guests: guest == null ? [] : [{ id: guest.id, name: guest.name, email: true, mobile: true }],
  });
}

const refused = (): Response =>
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
  const held: Record<Kind, ((answer: Response) => void)[]> = { coming: [], notReplied: [] };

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

function open(
  count: (kind: Kind) => Response | Promise<Response>,
  check: () => Response | Promise<Response> = () => json({}),
  state: unknown = { write: 'notReplied' },
): string[] {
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
  const sent: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    sent.push(line);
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
        return json({ guests: GUESTS });
      case 'GET /api/events/ev_1/messages/audiences':
        return json({
          audiences: [{ id: 'a_late', name: 'No reply yet', conditions: [{ type: 'notReplied' }] }],
          groups: [],
        });
      case 'POST /api/events/ev_1/messages/audience': {
        const { conditions } = JSON.parse(String(init?.body)) as { conditions: { type: Kind }[] };
        return count(conditions[0]?.type ?? 'coming');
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

const chip = (): HTMLElement => document.querySelector('[data-focus="to-chip"]') as HTMLElement;
const preview = (): HTMLElement => document.querySelector('[data-focus="preview"]') as HTMLElement;
const off = (): string | null => preview().getAttribute('aria-disabled');
const subject = (): HTMLInputElement => screen.getByRole('textbox', { name: 'Subject' });
const message = (): HTMLElement => screen.getByRole('textbox', { name: 'Message' });

async function ms(count: number): Promise<void> {
  await act(() => vi.advanceTimersByTimeAsync(count));
}

async function opened(): Promise<void> {
  await screen.findByRole('textbox', { name: 'Subject' });
  await vi.waitFor(() => expect(chip()).not.toBeNull());
}

function write(): void {
  fireEvent.change(subject(), { target: { value: 'Parking' } });
  message().textContent = 'Bring your ticket';
  fireEvent.input(message());
}

function pick(name: RegExp): void {
  if (screen.queryByRole('dialog', { name: 'To' }) == null) fireEvent.click(chip());
  fireEvent.click(within(screen.getByRole('dialog', { name: 'To' })).getByRole('radio', { name }));
}

function waiting(name = 'Hasn’t replied'): void {
  expect(chip().textContent).toBe(name);
  expect(screen.queryByText(NOBODY)).toBeNull();
  expect(screen.queryByText(FAILED)).toBeNull();
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  expect(off()).toBe('true');
  expect(preview().getAttribute('aria-describedby')).toBeNull();
}

async function lost(name = 'Hasn’t replied'): Promise<HTMLElement> {
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain(FAILED);
  expect(chip().textContent).toBe(name);
  expect(screen.queryByText(NOBODY)).toBeNull();
  expect(off()).toBe('true');

  return within(alert).getByRole('button', { name: 'Try again' });
}

async function counted(name = 'Hasn’t replied · 1'): Promise<void> {
  await vi.waitFor(() => expect(chip().textContent).toBe(name));
  expect(off()).toBe('false');
  expect(screen.queryByText(NOBODY)).toBeNull();
  expect(screen.queryByText(FAILED)).toBeNull();
}

async function nobody(): Promise<void> {
  expect(await screen.findByText(NOBODY)).toBeTruthy();
  expect(chip().textContent).toBe('Hasn’t replied · 0');
  expect(off()).toBe('true');
  expect(screen.queryByText(FAILED)).toBeNull();
}

describe('New message while its guests are counted (sc-203614)', () => {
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

  it('claims nobody only once the assistant’s audience is counted, focus in Subject', async () => {
    const held = counts();
    open(held.ask, undefined, null);
    fireEvent.click(await screen.findByRole('button', { name: 'New' }));
    await opened();
    write();
    await vi.waitFor(() => expect(sharedDraftNow('ev_1').composer?.held?.subject).toBe('Parking'));

    act(() => sharedDraftNow('ev_1').composer?.replace(DRAFTED));
    await vi.waitFor(() => expect(chip().textContent).toBe('Hasn’t replied'));
    await ms(1000);
    waiting();
    await vi.waitFor(() => expect(document.activeElement).toBe(subject()));

    await held.answer('notReplied', () => matching('notReplied', null));
    await nobody();
    act(() => sharedDraftNow('ev_1').composer?.undo());
    await vi.waitFor(() => expect(subject().value).toBe('Parking'));
    await vi.waitFor(() => expect(document.activeElement).toBe(subject()));
    expect(off()).toBe('false');
  });

  it('opens Preview as the guest who matches once the count is in', async () => {
    const held = counts();
    open(held.ask);
    await opened();
    write();
    await ms(1000);
    waiting();

    await held.answer('notReplied', () => matching('notReplied', 'g_bisi'));
    await counted();
    fireEvent.click(preview());
    expect(await screen.findByRole('heading', { name: 'As Bisi Ade will see it' })).toBeTruthy();
  });

  it.each([
    ['of nobody', () => matching('notReplied', null)],
    ['refused', refused],
  ])('keeps Coming when the earlier count comes back %s after it', async (_how, late) => {
    const held = counts();
    open(held.ask);
    await opened();
    await ms(1000);
    pick(/^Coming/u);
    expect(chip().textContent).toBe('Coming');
    waiting('Coming');
    await ms(1000);
    await held.answer('coming', () => matching('coming', 'g_ada'));
    await counted('Coming · 1');

    await held.answer('notReplied', late);
    await ms(LOST_MS);
    await counted('Coming · 1');
  });

  it('names To alone when Coming, already counted, becomes Hasn’t replied', async () => {
    const held = counts();
    open(held.ask);
    await opened();
    pick(/^Coming/u);
    await ms(1000);
    await held.answer('coming', () => matching('coming', 'g_ada'));
    await counted('Coming · 1');

    pick(/^Hasn’t replied/u);
    waiting();
    const row = within(screen.getByRole('dialog', { name: 'To' }))
      .getByRole('radio', { name: /^Hasn’t replied/u })
      .closest('label');
    expect(row?.textContent).toBe('Hasn’t replied');
    expect(screen.getByText('Counting…')).toBeTruthy();
  });

  it.each([
    ['is refused', async (held: ReturnType<typeof counts>) => held.answer('notReplied', refused)],
    ['never comes', async () => ms(LOST_MS)],
  ])('says so when the count %s, and Try again counts again', async (_how, lose) => {
    const held = counts();
    open(held.ask);
    await opened();
    write();
    message().focus();
    await ms(1000);
    await lose(held);
    const first = await lost();
    expect(document.activeElement).toBe(message());

    first.focus();
    fireEvent.click(first);
    waiting();
    expect(document.activeElement).toBe(preview());
    await ms(1000);
    await lose(held);
    const second = await lost();
    expect(document.activeElement).toBe(preview());

    fireEvent.click(second);
    await ms(1000);
    await held.answer('notReplied', () => matching('notReplied', 'g_bisi'));
    await counted();
    expect(document.activeElement).toBe(preview());
    expect(subject().value).toBe('Parking');
    expect(message().textContent).toBe('Bring your ticket');
  });

  it('says nobody when Try again finds nobody', async () => {
    const answer = vi.fn(() => matching('notReplied', null)).mockImplementationOnce(refused);
    open(answer);
    await opened();
    await ms(1000);
    fireEvent.click(await lost());
    waiting();
    await ms(1000);
    await nobody();
  });

  it('clears the failure at once for a saved audience with the same conditions', async () => {
    const held = counts();
    open(held.ask);
    await opened();
    await ms(1000);
    await held.answer('notReplied', refused);
    await lost();

    pick(/^No reply yet$/u);
    waiting('No reply yet');
    await ms(1000);
    await held.answer('notReplied', () => matching('notReplied', 'g_bisi'));
    await counted('No reply yet · 1 guest');
  });

  it.each([
    ['es', 'No se ha podido contar a los invitados de este público.', 'Reintentar'],
    ['fr', 'Impossible de compter les invités de cette audience.', 'Réessayer'],
    ['pt', 'Não foi possível contar os convidados deste público.', 'Tentar novamente'],
  ])('says it in %s', async (locale, line, action) => {
    open(refused);
    await opened();
    await ms(1000);
    await lost();
    await act(() => i18next.changeLanguage(locale));

    expect(screen.getByRole('alert').textContent).toContain(line);
    expect(within(screen.getByRole('alert')).getByRole('button', { name: action })).toBeTruthy();
  });

  it('refuses Send for nobody only once the check says so, and To takes the zero', async () => {
    const sent = open(refused, nobodyMatches);
    await opened();
    write();
    await ms(1000);
    await lost();

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText(REFUSED)).toBeTruthy();
    expect(sent).toContain('POST /api/events/ev_1/messages/check');
    await nobody();
  });

  it('keeps the number the check found, and learns who they are without being asked', async () => {
    const answer = vi
      .fn(() => matching('notReplied', 'g_bisi'))
      .mockImplementationOnce(refused)
      .mockImplementationOnce(refused);
    open(answer, () => json({ people: 1, toldByEmail: 1, cantBeTold: [] }));
    await opened();
    write();
    await ms(1000);
    await lost();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Change it' }));

    await waitFor(() => expect(chip().textContent).toBe('Hasn’t replied · 1'));
    expect(screen.queryByText(FAILED)).toBeNull();
    expect(screen.queryByText(NOBODY)).toBeNull();
    for (let step = 0; step < 12; step += 1) await ms(1000);
    await counted();
    expect(answer).toHaveBeenCalledTimes(3);
  });

  async function learnedOne(answer: () => Response): Promise<void> {
    open(answer, () => json({ people: 1, toldByEmail: 1, cantBeTold: [] }));
    await opened();
    write();
    await ms(1000);
    await lost();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Change it' }));
    await waitFor(() => expect(chip().textContent).toBe('Hasn’t replied · 1'));
  }

  it('keeps the number the check found for a saved audience with the same conditions', async () => {
    const answer = vi.fn(refused);
    await learnedOne(answer);
    const before = answer.mock.calls.length;

    pick(/^No reply yet/u);
    expect(chip().textContent).toBe('No reply yet · 1 guest');
    await ms(1000);
    expect(answer.mock.calls.length).toBeGreaterThan(before);
    expect(chip().textContent).toBe('No reply yet · 1 guest');
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('forgets the number the check found once To has other conditions', async () => {
    await learnedOne(refused);
    pick(/^Coming/u);
    waiting('Coming');
    pick(/^Hasn’t replied/u);
    waiting();
  });

  it('asks less and less often who the check found while the count keeps failing', async () => {
    const answer = vi.fn(refused);
    await learnedOne(answer);
    const before = answer.mock.calls.length;

    for (let step = 0; step < 60; step += 1) await ms(1000);
    const inFirstMinute = answer.mock.calls.length - before;
    expect(inFirstMinute).toBeGreaterThanOrEqual(3);
    expect(inFirstMinute).toBeLessThanOrEqual(5);

    for (let step = 0; step < 120; step += 1) await ms(1000);
    expect(answer.mock.calls.length - before - inFirstMinute).toBeLessThanOrEqual(3);
    expect(chip().textContent).toBe('Hasn’t replied · 1');
  }, 20_000);
});
