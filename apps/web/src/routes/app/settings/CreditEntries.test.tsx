import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setSessionState, type Session } from '../../../session.ts';
import { membership } from '../../../test-memberships.ts';
import { atWideWidth } from '../../../test-widths.ts';
import { routes } from '../../index.tsx';

function signedIn(organisation = membership()): void {
  const session: Session = {
    name: 'Folake Adeyemi',
    email: 'folake@ire.events',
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
  };

  __setSessionState({ status: 'signedIn', session });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const bought = (index: number) => ({
  key: `b${String(index)}`,
  kind: 'bought',
  credits: index,
  at: new Date(Date.UTC(2026, 10, 1) - index * 86_400_000).toISOString(),
  channel: null,
  units: null,
});

/** Answers the page's reads in turn: each answer is the next page, an error or a status. */
function answering(...pages: (() => Response)[]) {
  const sent: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = new URL(String(input));
    if (!url.pathname.endsWith('/billing/credits/entries')) throw new TypeError('Failed to fetch');
    sent.push(url.search);
    const next = pages.shift();
    if (next == null) throw new TypeError('Failed to fetch');

    return next();
  });

  return sent;
}

function open(at = '/app/settings/plan-and-billing/credits') {
  return render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [at] })} />);
}

beforeEach(() => {
  atWideWidth();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('All credit entries (sc-99054)', () => {
  it('shows 50 lines, Show more adds the next and says so, and focus moves to the first new line once the last arrives', async () => {
    signedIn();
    const first = Array.from({ length: 50 }, (_, index) => bought(index + 1));
    const rest = Array.from({ length: 5 }, (_, index) => bought(index + 51));
    const sent = answering(
      () => json({ timeZone: 'UTC', lines: first, next: 'cursor-50' }),
      () => json({}, 503),
      () => json({ timeZone: 'UTC', lines: rest, next: null }),
    );
    open();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'All credit entries' }),
    ).toBeTruthy();
    expect(await screen.findAllByText('Credits bought')).toHaveLength(50);

    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(
      await screen.findByText('More credit entries did not load. Try again in a moment.'),
    ).toBeTruthy();
    expect(screen.getAllByText('Credits bought')).toHaveLength(50);

    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    await vi.waitFor(() => expect(screen.getAllByText('Credits bought')).toHaveLength(55));
    expect(screen.getByText('5 more credit entries shown.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    expect(screen.queryByText(/More credit entries did not load/)).toBeNull();
    await vi.waitFor(() => expect(document.activeElement?.textContent).toContain(`+${String(51)}`));
    expect(sent).toEqual(['', '?before=cursor-50', '?before=cursor-50']);
  });

  it('says No credit entries yet with none, and shows a few with no Show more', async () => {
    signedIn();
    answering(() => json({ timeZone: 'UTC', lines: [], next: null }));
    const { unmount } = open();
    expect(await screen.findByText('No credit entries yet.')).toBeTruthy();
    unmount();

    answering(() => json({ timeZone: 'UTC', lines: [bought(1), bought(2)], next: null }));
    open();
    expect(await screen.findAllByText('Credits bought')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('says the entries did not load, and Try again reads them again', async () => {
    signedIn();
    answering(
      () => {
        throw new TypeError('Failed to fetch');
      },
      () => json({ timeZone: 'UTC', lines: [bought(1)], next: null }),
    );
    open();

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('Credit entries did not load.')).toBeTruthy();
    expect(
      within(alert).getByText(
        'Check your connection and try again. Nothing about your plan has changed.',
      ),
    ).toBeTruthy();
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Credits bought')).toBeTruthy();
  });

  it('gives somebody without billing.read the forbidden page', async () => {
    signedIn(membership({ permissions: ['events.read'] }));
    answering();
    open();

    expect(await screen.findByText('You do not have access to this')).toBeTruthy();
  });

  it('goes to Plan and billing from ‹ when opened by its address', async () => {
    signedIn();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      String(input).includes('/billing/credits/entries')
        ? json({ timeZone: 'UTC', lines: [], next: null })
        : json({}, 503),
    );
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Plan and billing' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Plan and billing' })).toBeTruthy();
  });
});
