import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState, type Session } from '../../session.ts';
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
const ORG = (CARDS.organisation as { organisation: { id: string } }).organisation.id;
const SUBSCRIPTION = CARDS.subscription as { plansVersion: { name: string } };
const ON = SUBSCRIPTION.plansVersion.name;
const PREFIX = `/api/support/organisations/${ORG}/billing`;

function signedIn(): void {
  const organisation = membership();
  const session: Session = {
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
  };

  __setSessionState({ status: 'signedIn', session });
}

function json(body: unknown, status = 200): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

const VERSIONS = [
  { name: '2027-01-04', publishedAt: '2027-01-04T09:15:00Z', inForce: true, on: false },
  { name: ON, publishedAt: '2026-10-19T08:00:00Z', inForce: false, on: true },
  { name: '2026-09-01', publishedAt: '2026-09-01T08:00:00Z', inForce: false, on: false },
];

/** The cards as the fixture has them, the versions as listed, a move answered by `moving`, and every read of the list after the first answered by `rereading`. */
function answering(
  moving: (to: string) => Response,
  rereading?: (listed: () => Response) => Promise<Response>,
) {
  const sent: { to: string; reason: string }[] = [];
  let on = ON;
  let versions = VERSIONS;
  let reads = 0;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = new URL(String(input)).pathname;
    if (!path.startsWith(PREFIX)) throw new TypeError('Failed to fetch');
    const card = path.slice(PREFIX.length).replace(/^\//u, '') || 'organisation';
    if (card === 'plans-versions') {
      reads += 1;
      const listed = () => json({ versions });

      return reads > 1 && rereading != null ? rereading(listed) : listed();
    }
    if (card === 'plans-version' && init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as { to: string; reason: string };
      sent.push(body);
      const answer = moving(body.to);
      if (answer.status === 204) on = body.to;
      else if (answer.status === 409) versions = versions.filter((one) => one.name !== body.to);

      return answer;
    }
    if (card === 'subscription')
      return json({ ...SUBSCRIPTION, plansVersion: { ...SUBSCRIPTION.plansVersion, name: on } });
    const body = CARDS[card];

    return body === undefined ? json({ status: 404 }, 404) : json(body);
  });

  return sent;
}

const WITHDRAWN = () =>
  json(
    {
      type: 'https://soirely.com/errors/conflict',
      title: 'Conflict',
      status: 409,
      plansVersion: 'withdrawn',
    },
    409,
  );

function scrolledDown(dialog: HTMLElement): HTMLElement {
  const body = dialog.querySelector<HTMLElement>('.desk-dialog-body');
  if (body == null) throw new Error('The dialog has no body.');
  body.scrollTop = 120;

  return body;
}

async function pickAndMove(dialog: HTMLElement, row: number) {
  fireEvent.click((await within(dialog).findAllByRole('radio'))[row] as HTMLElement);
  fireEvent.change(within(dialog).getByLabelText('Reason'), {
    target: { value: 'Moved by mistake, ticket 4319' },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Move' }));
}

async function openDialog() {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/support/organisations/${ORG}/billing`],
  });
  render(<RouterProvider router={router} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Change plans version…' }));

  return screen.findByRole('dialog', { name: 'Change plans version' });
}

beforeEach(() => {
  atWideWidth();
  signedIn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Change plans version on Billing (sc-147458)', () => {
  it('lists every version, marks the one in force and the one it is on, and moves this subscription', async () => {
    const sent = answering(() => json(null, 204));
    const dialog = await openDialog();

    const radios = await within(dialog).findAllByRole('radio');
    expect(radios.map((one) => (one as HTMLInputElement).value)).toEqual([
      '2027-01-04',
      ON,
      '2026-09-01',
    ]);
    expect(within(dialog).getByText('In force')).toBeTruthy();
    expect(within(dialog).getByText('This subscription is on it')).toBeTruthy();
    expect(radios.some((one) => (one as HTMLInputElement).checked)).toBe(false);

    fireEvent.click(radios[0] as HTMLElement);
    expect(
      within(dialog).getByText(
        `Only Ìrè Events moves, at once, from ${ON} to 2027-01-04. Its plan and current period stay as they are.`,
      ),
    ).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('Reason'), {
      target: { value: 'Promised December’s terms, ticket 4311' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Move' }));

    expect(await screen.findByText('Ìrè Events is now on plans version 2027-01-04.')).toBeTruthy();
    expect(sent).toEqual([{ to: '2027-01-04', reason: 'Promised December’s terms, ticket 4311' }]);
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(screen.getByText(/^2027-01-04, in force from /u)).toBeTruthy());
  });

  it('refuses no version, the version it is on and no reason before sending anything', async () => {
    const sent = answering(() => json(null, 204));
    const dialog = await openDialog();
    await within(dialog).findAllByRole('radio');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Move' }));
    expect(within(dialog).getByText('Choose a plans version.')).toBeTruthy();
    expect(within(dialog).getByText('Enter a reason.')).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('radio', { name: new RegExp(ON, 'u') }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Move' }));
    expect(
      within(dialog).getByText(`This subscription is already on ${ON}. Choose another version.`),
    ).toBeTruthy();
    expect(sent).toEqual([]);
  });

  it('puts the focus on the first version left when the newest is withdrawn while open', async () => {
    answering(() =>
      json(
        {
          type: 'https://soirely.com/errors/conflict',
          title: 'Conflict',
          status: 409,
          plansVersion: 'withdrawn',
        },
        409,
      ),
    );
    const dialog = await openDialog();

    fireEvent.click((await within(dialog).findAllByRole('radio'))[0] as HTMLElement);
    fireEvent.change(within(dialog).getByLabelText('Reason'), {
      target: { value: 'Moved by mistake, ticket 4319' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Move' }));

    await waitFor(() => expect(within(dialog).getAllByRole('radio')).toHaveLength(2));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(dialog).getByRole('radio', { name: new RegExp(ON, 'u') }),
      ),
    );
  });

  it('says a version withdrawn since the list loaded changed nothing, and lists the rest', async () => {
    const sent = answering(() =>
      json(
        {
          type: 'https://soirely.com/errors/conflict',
          title: 'Conflict',
          status: 409,
          plansVersion: 'withdrawn',
        },
        409,
      ),
    );
    const dialog = await openDialog();

    fireEvent.click((await within(dialog).findAllByRole('radio'))[2] as HTMLElement);
    fireEvent.change(within(dialog).getByLabelText('Reason'), {
      target: { value: 'Moved by mistake, ticket 4319' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Move' }));

    expect(
      await within(dialog).findByText(
        '2026-09-01 has been withdrawn since this list loaded, so nothing changed. Choose another version.',
      ),
    ).toBeTruthy();
    await waitFor(() => expect(within(dialog).getAllByRole('radio')).toHaveLength(2));
    expect(
      within(dialog)
        .getAllByRole('radio')
        .some((one) => (one as HTMLInputElement).checked),
    ).toBe(false);
    await waitFor(() =>
      expect(document.activeElement).toBe(within(dialog).getAllByRole('radio')[0]),
    );
    expect(sent).toHaveLength(1);
  });

  it('scrolls the dialog to its top with the refusal, before the list is read again', async () => {
    let release: () => void = () => {};
    answering(WITHDRAWN, (listed) => new Promise((done) => (release = () => done(listed()))));
    const dialog = await openDialog();
    await within(dialog).findAllByRole('radio');
    const body = scrolledDown(dialog);

    await pickAndMove(dialog, 0);

    expect(
      await within(dialog).findByText(/has been withdrawn since this list loaded/u),
    ).toBeTruthy();
    expect(within(dialog).getAllByRole('radio')).toHaveLength(3);
    expect(body.scrollTop).toBe(0);
    release();
    await waitFor(() => expect(within(dialog).getAllByRole('radio')).toHaveLength(2));
  });

  it('scrolls to the refusal when the list cannot be read again', async () => {
    answering(WITHDRAWN, async () => json({ status: 500 }, 500));
    const dialog = await openDialog();
    await within(dialog).findAllByRole('radio');
    const body = scrolledDown(dialog);

    await pickAndMove(dialog, 0);

    expect(
      await within(dialog).findByText(/has been withdrawn since this list loaded/u),
    ).toBeTruthy();
    expect(body.scrollTop).toBe(0);
  });

  it('leaves the focus in Reason when the agent moved it there before the list came back', async () => {
    let release: () => void = () => {};
    answering(WITHDRAWN, (listed) => new Promise((done) => (release = () => done(listed()))));
    const dialog = await openDialog();

    await pickAndMove(dialog, 0);
    await within(dialog).findByText(/has been withdrawn since this list loaded/u);
    const reason = within(dialog).getByLabelText('Reason');
    reason.focus();
    release();

    await waitFor(() => expect(within(dialog).getAllByRole('radio')).toHaveLength(2));
    await new Promise((done) => window.setTimeout(done, 100));
    expect(document.activeElement).toBe(reason);
  });
});
