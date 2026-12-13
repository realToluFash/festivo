import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState, type Session } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';
import { refusalOf, renameCheck } from './templateListArea.ts';
import { budgetView } from './quotesArea.ts';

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

const LONDON = { id: 'london', name: 'Wedding, London', costs: 9, currency: 'GBP', changes: true };
const SUMMER = { id: 'summer', name: 'Summer party', costs: 1, currency: 'EUR', changes: true };

const AT = '/app/events/ev_1/budget/templates';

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

const problem = (status: number, type: string, fields: Record<string, unknown> = {}) =>
  new Response(
    JSON.stringify({ type: `https://soirely.com/errors/${type}`, title: type, status, ...fields }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );

type Answer = (body: unknown) => Response | Promise<Response>;

function serve(answers: Record<string, Answer>, at = AT): { line: string; body: unknown }[] {
  const sent: { line: string; body: unknown }[] = [];
  signedIn();

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    sent.push({ line, body });

    const answer = answers[line];
    if (answer != null) return answer(body);
    if (line === 'GET /api/events/ev_1') return json({ event: EVENT });
    if (line === 'GET /api/events/ev_1/budget/templates')
      return json({ administers: true, templates: [LONDON, SUMMER] });

    return json({});
  });
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [at] })} />);

  return sent;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Templates: rename or delete a saved template (sc-2016)', () => {
  it('reads its page from the path under budget/', () => {
    expect(budgetView('templates')).toEqual({ kind: 'templates' });
  });

  it('lists every template with its count and currency, Rename and Delete named for it', async () => {
    serve({});

    expect(await screen.findByRole('heading', { level: 1, name: 'Templates' })).toBeTruthy();
    const list = await screen.findByRole('list', { name: 'Templates' });
    expect(within(list).getByText('9 costs, in GBP')).toBeTruthy();
    expect(within(list).getByText('1 cost, in EUR')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Rename Wedding, London' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete Summer party' })).toBeTruthy();
    expect(screen.queryByText(/You can rename or delete the templates you saved/u)).toBeNull();
    expect(screen.getByRole('status')).toBeTruthy();
  });

  it('gives a Lead the line, and no actions on a template they may not change', async () => {
    serve({
      'GET /api/events/ev_1/budget/templates': () =>
        json({ administers: false, templates: [{ ...LONDON, changes: false }, SUMMER] }),
    });

    expect(
      await screen.findByText(
        'You can rename or delete the templates you saved. An Owner or Admin can change the rest.',
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Rename Wedding, London' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Rename Summer party' })).toBeTruthy();
  });

  it('says there are none yet, never an empty list', async () => {
    serve({
      'GET /api/events/ev_1/budget/templates': () => json({ administers: true, templates: [] }),
    });

    expect(
      await screen.findByText('No templates yet. Save one from a budget with Save as template.'),
    ).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Templates' })).toBeNull();
  });

  it('renames with the name trimmed, and the row shows the new name', async () => {
    const sent = serve({ 'PATCH /api/events/ev_1/budget/templates/london': () => json({}) });

    fireEvent.click(await screen.findByRole('button', { name: 'Rename Wedding, London' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rename template' });
    const name = within(dialog).getByLabelText('Name');
    expect((name as HTMLInputElement).value).toBe('Wedding, London');
    fireEvent.change(name, { target: { value: '  Wedding in London ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Wedding in London')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent).toContainEqual({
      line: 'PATCH /api/events/ev_1/budget/templates/london',
      body: { name: 'Wedding in London' },
    });
  });

  it('closes with nothing sent when the name is unchanged, and refuses a blank one at the field', async () => {
    const sent = serve({});

    fireEvent.click(await screen.findByRole('button', { name: 'Rename Wedding, London' }));
    let dialog = await screen.findByRole('dialog', { name: 'Rename template' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Rename Wedding, London' }));
    dialog = await screen.findByRole('dialog', { name: 'Rename template' });
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: '  ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Enter a name for the template.')).toBeTruthy();
    expect(sent.some((one) => one.line.startsWith('PATCH'))).toBe(false);
  });

  it('shows a taken name as the server’s field error, and keeps the dialog on no answer', async () => {
    let online = true;
    serve({
      'PATCH /api/events/ev_1/budget/templates/london': () => {
        if (!online) throw new TypeError('Failed to fetch');

        return problem(422, 'validation_failed', {
          violations: [
            {
              propertyPath: 'name',
              message: 'A template with that name already exists. Choose another name.',
            },
          ],
        });
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Rename Wedding, London' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rename template' });
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'summer party' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText(
        'A template with that name already exists. Choose another name.',
      ),
    ).toBeTruthy();

    online = false;
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Wedding, 2030' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText(
        'The template was not saved. Check your connection and try again.',
      ),
    ).toBeTruthy();
    expect((within(dialog).getByLabelText('Name') as HTMLInputElement).value).toBe('Wedding, 2030');
  });

  it('asks before deleting, opening on Cancel, then says it was deleted', async () => {
    serve({
      'DELETE /api/events/ev_1/budget/templates/london': () => new Response(null, { status: 204 }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Delete Wedding, London' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Delete template' });
    expect(
      within(ask).getByText(
        'Delete the template “Wedding, London”? Budgets already started from it keep their costs. This cannot be undone.',
      ),
    ).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(within(ask).getByRole('button', { name: 'Cancel' })),
    );
    fireEvent.click(within(ask).getByRole('button', { name: 'Delete template' }));

    expect(await screen.findByText('“Wedding, London” was deleted.')).toBeTruthy();
    expect(screen.queryByText('9 costs, in GBP')).toBeNull();
  });

  it('says a template deleted elsewhere was already deleted, and takes its row away', async () => {
    let listed = [LONDON, SUMMER];
    serve({
      'GET /api/events/ev_1/budget/templates': () => json({ administers: true, templates: listed }),
      'DELETE /api/events/ev_1/budget/templates/summer': () => {
        listed = [LONDON];

        return problem(404, 'not_found');
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Delete Summer party' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Delete template' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Delete template' }));

    expect(await screen.findByText('That template was already deleted.')).toBeTruthy();
    expect(screen.queryByText('Summer party')).toBeNull();
  });

  it('never says a template was deleted to someone no longer on the event', async () => {
    let onEvent = true;
    serve({
      'GET /api/events/ev_1/budget/templates': () =>
        onEvent ? json({ administers: true, templates: [LONDON] }) : problem(404, 'not_found'),
      'PATCH /api/events/ev_1/budget/templates/london': () => {
        onEvent = false;

        return problem(404, 'not_found');
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Rename Wedding, London' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rename template' });
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Wedding, 2030' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText('Nothing was changed. This event is no longer available.'),
    ).toBeTruthy();
    expect(screen.queryByText('That template was already deleted.')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Rename/u })).toBeNull();
  });

  it('takes Rename and Delete off a row the caller may no longer change', async () => {
    serve({
      'PATCH /api/events/ev_1/budget/templates/london': () => problem(403, 'permission_required'),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Rename Wedding, London' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rename template' });
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Wedding, 2030' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('You can no longer change that template.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Rename Wedding, London' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Rename Summer party' })).toBeTruthy();
  });

  it('reads each refusal as the AC sorts them', () => {
    expect(refusalOf(new TypeError('Failed to fetch'))).toEqual({ kind: 'offline' });
    expect(renameCheck(' Wedding ', 'Wedding')).toBe('unchanged');
    expect(renameCheck('wedding', 'Wedding')).toBeNull();
    expect(renameCheck('', 'Wedding')).toBe('blank');
  });
});

describe('Start from an earlier budget, its template deleted elsewhere (sc-2016)', () => {
  it('brings nothing across, says so and lists the sources again without it', async () => {
    const template = {
      kind: 'template',
      id: 'london',
      name: 'Wedding, London',
      type: 'wedding',
      startsOn: null,
      city: null,
      costs: 9,
      currency: 'GBP',
    };
    let groups = [{ kind: 'same_type', sources: [template] }];
    serve(
      {
        'GET /api/events/ev_1/budget': () =>
          json({
            currency: 'GBP',
            confirmed: '0.00',
            potential: '0.00',
            perHead: null,
            notPriced: 0,
            quantities: {},
            lines: [],
          }),
        'GET /api/events/ev_1/budget/sources': () => json({ typed: true, groups }),
        'GET /api/events/ev_1/budget/sources/template/london': () => {
          groups = [];

          return problem(404, 'not_found');
        },
      },
      '/app/events/ev_1/budget/start',
    );

    expect(
      await screen.findByText('That template was deleted, so nothing was brought across.'),
    ).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Wedding, London')).toBeNull());
  });
});
