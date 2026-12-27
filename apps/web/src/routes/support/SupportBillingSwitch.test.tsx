import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState } from '../../session.ts';
import { membership } from '../../test-memberships.ts';
import { atWideWidth } from '../../test-widths.ts';
import { routes } from '../index.tsx';

const CARDS = JSON.parse(
  readFileSync(
    join(
      import.meta.dirname,
      '../../../../../services/api/tests/Fixtures/SupportBilling/cards.json',
    ),
    'utf8',
  ),
) as Record<string, Record<string, unknown>>;

const A = { id: 'org-a', name: 'Ìrè Events' };
const B = { id: 'org-b', name: 'Ìrè Weddings' };
const STAFF_LINE = 'Staff only · Ana Lima, billing support';
const UNKNOWN = {
  type: 'https://soirely.com/errors/not_found',
  title: 'Not found.',
  status: 404,
  organisation: 'unknown',
  staff: 'Ana Lima',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

const contact = (id: string) => `billing@${id}.example`;

function cardOf(id: string, card: string): Response {
  if (card === 'account')
    return json({ ...CARDS.account, contactEmail: contact(id), organisations: [A, B] });
  if (card === 'overrides')
    return json({
      offered: { limits: [], features: [] },
      window: { first: '2026-12-12', last: '2027-01-10', days: 30 },
      active: [],
      ended: [],
    });
  if (card === 'cancellations') return json({ purchases: [], cases: [] });

  return json(CARDS[card]);
}

const identityOf = (one: typeof A) => json({ ...CARDS.organisation, organisation: one });

/** Answers at once, except a path given to `hold`: that one waits until its release is called. */
function server() {
  const waiting = new Map<string, ((response: Response) => void)[]>();
  const held = new Set<string>();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const path = new URL(String(input)).pathname;
    const [, id = '', card = 'identity'] =
      /^\/api\/support\/organisations\/([^/]+)\/billing(?:\/(.+))?$/u.exec(path) ?? [];
    const key = `${id}/${card}`;
    if (held.has(key))
      return new Promise<Response>((resolve) => {
        waiting.set(key, [...(waiting.get(key) ?? []), resolve]);
      });

    return card === 'identity' ? identityOf(id === A.id ? A : B) : cardOf(id, card);
  });

  return {
    hold: (key: string) => held.add(key),
    /** Answers the oldest request still waiting on `key`. */
    release: async (key: string, response: Response) => {
      await waitFor(() => expect(waiting.get(key)?.length ?? 0).toBeGreaterThan(0));
      await act(async () => waiting.get(key)?.shift()?.(response));
    },
  };
}

/** Runs a zero timeout at once, as a browser may before React commits: focus given ahead of the commit is then always lost. */
function zeroTimeoutsRunAtOnce() {
  const real = globalThis.setTimeout;
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
    run: () => void,
    wait?: number,
    ...rest: []
  ) => {
    if (wait !== 0) return real(run, wait, ...rest);
    run();
    return real(() => {}, 0);
  }) as typeof setTimeout);
}

async function openA() {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/support/organisations/${A.id}/billing`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByText(contact(A.id));

  return router;
}

const follow = (name: string) =>
  fireEvent.click(screen.getByRole('link', { name: `${name}, Billing` }));
const named = () => document.querySelector('.sb-org')?.textContent ?? null;
const thisOne = () =>
  screen.getByText('This organisation', { selector: '.ct-on' }).parentElement?.textContent;

function expectNoOrganisation(buttons: string[] = []) {
  expect(screen.getByText('Soirely Support')).toBeTruthy();
  expect(screen.getByText(STAFF_LINE)).toBeTruthy();
  expect(document.body.textContent).not.toMatch(/Ìrè/u);
  expect(screen.queryAllByRole('heading', { level: 2 })).toHaveLength(0);
  expect(screen.queryAllByRole('link')).toHaveLength(0);
  expect(screen.queryAllByRole('button').map((one) => one.textContent)).toEqual(buttons);
}

async function expectWhole(one: typeof A) {
  await screen.findByText(contact(one.id));
  expect(named()).toBe(one.name);
  expect(thisOne()).toBe(`${one.name} · This organisation`);
  expect(screen.queryByText(contact(one === A ? B.id : A.id))).toBeNull();
}

/** Every name and contact drawn together, commit by commit: a pair from two organisations fails however briefly it shows. */
function watchPairs() {
  const mixed: string[] = [];
  const observer = new MutationObserver(() => {
    const name = named();
    const words = document.body.textContent ?? '';
    if (name === A.name && words.includes(contact(B.id))) mixed.push('A with B’s card');
    if (name === B.name && words.includes(contact(A.id))) mixed.push('B with A’s card');
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });

  return { mixed, stop: () => observer.disconnect() };
}

describe('Switching organisation on Billing in the support console (sc-207960)', () => {
  let pairs: ReturnType<typeof watchPairs>;

  beforeEach(() => {
    atWideWidth();
    const organisation = membership();
    __setSessionState({
      status: 'signedIn',
      session: {
        name: 'Ana Lima',
        email: 'ana@soirely.example',
        verified: true,
        complete: true,
        awaiting: null,
        userId: 'u1',
        needsOrganisation: false,
        organisation,
        organisations: [organisation],
        organisationCountry: null,
        timezone: 'Africa/Lagos',
        waitingFor: null,
        hasPassword: true,
        providers: [],
      },
    });
    pairs = watchPairs();
  });

  afterEach(async () => {
    pairs.stop();
    vi.restoreAllMocks();
    await i18next.changeLanguage('en');
    expect(pairs.mixed).toEqual([]);
  });

  it('names nobody and offers no action until the destination is confirmed, then shows it whole', async () => {
    const api = server();
    await openA();
    api.hold('org-b/identity');
    follow(B.name);

    expect((await screen.findByRole('status')).textContent).toBe('Loading billing…');
    expect(screen.getByRole('heading', { level: 1, name: 'Billing' })).toBeTruthy();
    expectNoOrganisation();

    zeroTimeoutsRunAtOnce();
    await api.release('org-b/identity', identityOf(B));
    await expectWhole(B);
    expect(await screen.findByRole('button', { name: 'Grant credits…' })).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })),
    );
  });

  it('shows the confirmed name over a card still loading, then that card as the destination’s', async () => {
    const api = server();
    await openA();
    api.hold('org-b/account');
    follow(B.name);

    expect(await screen.findByText('Loading billing account…')).toBeTruthy();
    expect(named()).toBe(B.name);
    expect(screen.queryByText('This organisation')).toBeNull();

    await api.release('org-b/account', cardOf(B.id, 'account'));
    await expectWhole(B);
  });

  it('keeps the organisation gone back to when the other’s answer arrives late, and loads forward again', async () => {
    const api = server();
    const router = await openA();
    api.hold('org-b/identity');
    api.hold('org-a/identity');
    follow(B.name);
    await screen.findByText('Loading billing…');

    await act(() => router.navigate(-1));
    expectNoOrganisation();
    await api.release('org-b/identity', identityOf(B));
    expectNoOrganisation();
    await api.release('org-a/identity', identityOf(A));
    await expectWhole(A);

    await act(() => router.navigate(1));
    expectNoOrganisation();
    await api.release('org-b/identity', identityOf(B));
    await expectWhole(B);
  });

  it('says Organisation not found under the staff header when the destination has gone', async () => {
    const api = server();
    await openA();
    api.hold('org-b/identity');
    follow(B.name);
    await screen.findByText('Loading billing…');
    zeroTimeoutsRunAtOnce();
    await api.release('org-b/identity', json(UNKNOWN, 404));

    const title = await screen.findByRole('heading', { level: 1, name: 'Organisation not found' });
    expectNoOrganisation();
    await waitFor(() => expect(document.activeElement).toBe(title));
  });

  it('offers Try again when the destination did not load, and opens it once it does', async () => {
    const api = server();
    await openA();
    api.hold('org-b/identity');
    follow(B.name);
    await api.release('org-b/identity', json({ status: 500 }, 500));

    expect((await screen.findByRole('alert')).textContent).toContain('This page did not load.');
    expectNoOrganisation(['Try again']);

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Loading billing…')).toBeTruthy();
    expectNoOrganisation();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })),
    );

    await api.release('org-b/identity', identityOf(B));
    await expectWhole(B);
  });

  it('keeps the destination’s name and other cards when one card fails, and recovers it', async () => {
    const api = server();
    await openA();
    api.hold('org-b/usage');
    follow(B.name);
    await api.release('org-b/usage', json({ status: 500 }, 500));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Usage did not load.');
    await expectWhole(B);

    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await api.release('org-b/usage', cardOf(B.id, 'usage'));
    expect(await screen.findByText('18.4 GB of 100 GB')).toBeTruthy();
    expect(named()).toBe(B.name);
  });
});
