import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState, type Session } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';

const IRE = membership({ id: 'org_1', name: 'Ìrè Events' });

const EVENT = {
  id: 'ev_1',
  organisationId: 'org_1',
  name: 'Adaeze and Tunde',
  type: 'wedding',
  status: 'live',
  startsAt: '2030-11-14T16:00:00+00:00',
  endsAt: '2030-11-16T02:00:00+00:00',
  timeZone: 'Europe/London',
  dayCount: 3,
  currency: 'GBP',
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

const OBI = { id: 'p_obi', name: 'Mr and Mrs Obi' };

const LINK = {
  id: 'l_obi',
  scope: 'payer',
  category: null,
  payer: OBI,
  endsOn: null,
  passphrase: false,
  opens: 3,
  lastOpenedAt: '2026-11-02T10:00:00+00:00',
  createdBy: 'Folake Adeyemi',
  createdAt: '2026-11-01T10:00:00+00:00',
  revokedAt: null,
  live: true,
};

function links(fields: Record<string, unknown> = {}) {
  return {
    timeZone: 'Europe/London',
    today: '2026-11-03',
    categories: ['catering', 'flowers'],
    payers: [OBI],
    links: [LINK],
    ...fields,
  };
}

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
    organisation: IRE,
    organisations: [IRE],
    organisationCountry: null,
    timezone: null,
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

const problem = (status: number, type: string, violations: unknown[] = []) =>
  new Response(
    JSON.stringify({ type: `https://soirely.com/errors/${type}`, title: type, status, violations }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );

type Answer = (body: unknown) => Response | Promise<Response>;

function serve(answers: Record<string, Answer>): { line: string; body: unknown }[] {
  const sent: { line: string; body: unknown }[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    sent.push({ line, body });

    const answer = answers[line];
    if (answer != null) return answer(body);
    if (line === 'GET /api/events/ev_1') return json({ event: EVENT });
    if (line === 'GET /api/events/ev_1/budget/share-links') return json(links());

    return json({});
  });
  signedIn();
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1/budget/share'] })}
    />,
  );

  return sent;
}

afterEach(() => vi.restoreAllMocks());

describe('Share on Budget (sc-94)', () => {
  it('lists each link with what it shows, its state, its opens and who made it', async () => {
    serve({});

    expect(await screen.findByRole('heading', { level: 1, name: 'Share' })).toBeTruthy();
    const row = screen.getByText('Mr and Mrs Obi’s share').closest('li')!;
    expect(within(row).getByText('Live')).toBeTruthy();
    expect(row.textContent).toMatch(
      /One payer’s share · No end date · Opened 3 times, last on Mon,? (2 Nov|Nov 2) · Made by Folake Adeyemi/u,
    );
    expect(within(row).getByRole('button', { name: 'Revoke' })).toBeTruthy();
  });

  it('reads No links yet beside Create a link, never an empty table', async () => {
    serve({ 'GET /api/events/ev_1/budget/share-links': () => json(links({ links: [] })) });

    expect(await screen.findByText('No links yet.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Create a link' }).length).toBeGreaterThan(0);
  });

  it('refuses a category scope with none chosen at the field, before sending', async () => {
    const sent = serve({});

    fireEvent.click(await screen.findByRole('radio', { name: 'One category' }));
    fireEvent.submit(screen.getByRole('combobox', { name: 'Category' }).closest('form')!);

    expect(await screen.findByText('Choose a category.')).toBeTruthy();
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/budget/share-links')).toBe(false);
  });

  it('creates a link, puts it first and shows the address once', async () => {
    const made = { ...LINK, id: 'l_new', opens: 0, lastOpenedAt: null };
    const sent = serve({
      'POST /api/events/ev_1/budget/share-links': () =>
        json({ link: made, token: 'Q7v4abcdefghijkmnopqrs' }, 201),
    });

    const passphrase = await screen.findByLabelText('Passphrase · Optional');
    fireEvent.change(passphrase, { target: { value: 'marigold-lace' } });
    fireEvent.submit(passphrase.closest('form')!);

    expect(await screen.findByRole('heading', { name: 'Link created' })).toBeTruthy();
    expect((screen.getByLabelText('The link') as HTMLInputElement).value).toBe(
      `${window.location.origin}/b/Q7v4abcdefghijkmnopqrs`,
    );
    expect(sent.find((one) => one.line.startsWith('POST'))?.body).toEqual({
      scope: 'payer',
      category: null,
      payerId: 'p_obi',
      endsOn: null,
      passphrase: 'marigold-lace',
    });
  });

  it('shows the server’s refusal under its field', async () => {
    serve({
      'POST /api/events/ev_1/budget/share-links': () =>
        problem(422, 'validation_failed', [{ propertyPath: 'endsOn', message: 'x', code: 'x' }]),
    });

    const ends = await screen.findByLabelText('Ends on · Optional');
    fireEvent.change(ends, { target: { value: '2026-11-04' } });
    fireEvent.submit(ends.closest('form')!);

    expect(await screen.findByText('Choose a date after today.')).toBeTruthy();
  });

  it('asks once in the row, then revokes at once', async () => {
    const sent = serve({
      'DELETE /api/events/ev_1/budget/share-links/l_obi': () =>
        json({ link: { ...LINK, revokedAt: '2026-11-03T12:00:00+00:00', live: false } }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Revoke' }));
    const ask = screen.getByRole('group', {
      name: 'Revoke Mr and Mrs Obi’s share? Anyone holding it sees nothing from now on.',
    });
    fireEvent.click(within(ask).getByRole('button', { name: 'Revoke' }));

    expect(await screen.findByText('Ended')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Revoke' })).toBeNull();
    expect(
      sent.some((one) => one.line === 'DELETE /api/events/ev_1/budget/share-links/l_obi'),
    ).toBe(true);
  });
});
