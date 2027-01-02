import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setSessionState, type Session } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';

vi.mock('../../../guestImportFile.ts', async (actual) => {
  const real = await actual<typeof import('../../../guestImportFile.ts')>();
  const { fileRefusal } = await import('@soirely/domain');

  return {
    ...real,
    readImportFile: async (file: File) => {
      const refused = fileRefusal(file.name, file.size);
      if (refused != null) return { kind: 'refused', why: refused };

      const bytes = await new Promise<ArrayBuffer>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as ArrayBuffer);
        reader.readAsArrayBuffer(file);
      });

      return real.readText(file.name, new Uint8Array(bytes));
    },
  };
});

const IRE = membership({ id: 'org_1', name: 'Ìrè Events' });

const EVENT = {
  id: 'ev_1',
  organisationId: 'org_1',
  organisationCountry: 'NG',
  name: 'Adaeze and Tunde',
  type: 'wedding',
  status: 'live',
  startsAt: '2030-11-14T16:00:00+01:00',
  endsAt: '2030-11-15T02:00:00+01:00',
  timeZone: 'Africa/Lagos',
  dayCount: 2,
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

const EMEKA = {
  id: 'g_emeka',
  fullName: 'Emeka Obi',
  email: null,
  mobile: '+447400123789',
  reply: 'noReply',
  invitation: null,
  companions: [],
};

const LIST = {
  guests: [EMEKA],
  counts: { people: 1, guests: 1, companions: 0 },
  groups: [{ id: 'grp_friends', name: 'Friends', counts: { people: 1, guests: 1, companions: 0 } }],
  ungrouped: { people: 0, guests: 0, companions: 0 },
};

const HEADCOUNT = {
  headcount: {
    counts: {
      onList: 1,
      notYetInvited: 1,
      invited: 0,
      accepted: 0,
      maybe: 0,
      awaitingReply: 0,
      held: 0,
      heldBy: { hostNoReply: 0, hostMaybe: 0, hostNotComing: 0 },
      declined: 0,
      walkIns: 0,
      attended: 0,
      expected: 0,
    },
    byGroup: [],
    byDietaryNeed: { addsUp: false, needs: [] },
  },
};

const FILE = [
  'Name,Email,Mobile,Group,Plus ones,Table pref',
  'Adaeze Okafor,ada@mail.com,+44 7400 123456,Friends,1,Window',
  'Tomás Ruiz,tomas@gmial.con,,,0,',
  'Emeka Obi,,+44 7400 123789,,,',
].join('\n');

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
    organisationCountry: 'GB',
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

function problem(code: string, status: number, more: Record<string, unknown> = {}): Response {
  return new Response(
    JSON.stringify({ type: `https://soirely.com/errors/${code}`, title: code, status, ...more }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

type Answer = (body: unknown) => Response | Promise<Response>;

let router: ReturnType<typeof createMemoryRouter> | null = null;

function onImport(
  answers: Record<string, Answer> = {},
  permissions: string[] = OWNER_PERMISSIONS,
  at = '/app/events/ev_1/guests/import',
): { line: string; body: unknown; key: string | null }[] {
  const sent: { line: string; body: unknown; key: string | null }[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    sent.push({ line, body, key: new Headers(init?.headers).get('Idempotency-Key') });
    const answer = answers[line];
    if (answer != null) return answer(body);
    if (line === 'GET /api/events/ev_1') return json({ event: { ...EVENT, permissions } });
    if (line === 'GET /api/events/ev_1/guests') return json(LIST);
    if (line === 'GET /api/events/ev_1/headcount') return json(HEADCOUNT);

    return json({});
  });
  router = createMemoryRouter(routes, { initialEntries: [at] });
  render(<RouterProvider router={router} />);

  return sent;
}

async function choose(name: string, text: string): Promise<void> {
  await screen.findByRole('heading', { name: 'Import guests' });
  const input = screen.getByTestId('import-file') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File([text], name)] } });
}

async function toFixRows(): Promise<void> {
  await choose('Guests.csv', FILE);
  await screen.findByRole('heading', { name: 'Which column means what' });
  fireEvent.change(screen.getByRole('combobox', { name: 'Means: Table pref' }), {
    target: { value: 'note' },
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Next · fix 2 rows' }));
  await screen.findByRole('heading', { name: '2 of 3 rows need a look' });
}

function rowOf(name: string): HTMLElement {
  const heading = screen.getByRole('heading', { name, level: 3 });

  return heading.closest('li') ?? heading;
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-28T12:00:00Z'));
  window.localStorage.clear();
  signedIn();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Import guests from a spreadsheet (sc-3781)', () => {
  it('shows Import beside Add guest for guests.manage only', async () => {
    onImport({}, OWNER_PERMISSIONS, '/app/events/ev_1/guests');
    expect(await screen.findByRole('link', { name: 'Import' })).toBeTruthy();
    cleanup();
    vi.restoreAllMocks();

    onImport(
      {},
      OWNER_PERMISSIONS.filter((one) => one !== 'guests.manage'),
      '/app/events/ev_1/guests',
    );
    await screen.findByRole('heading', { name: 'Guests' });
    expect(screen.queryByRole('link', { name: 'Import' })).toBeNull();
  });

  it('refuses a file of the wrong type, naming it, with the drop area kept under it', async () => {
    onImport();
    await choose('Seating plan.pdf', 'x');

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('That file isn’t a spreadsheet')).toBeTruthy();
    expect(alert.textContent).toContain('“Seating plan.pdf” isn’t a file Import reads.');
    expect(alert.textContent).toContain('Nothing was imported, and your guest list is as it was.');
    expect(screen.getByRole('button', { name: /Drop the file here/u })).toBeTruthy();
  });

  it('says what is missing on Columns, and Next puts focus on the column to decide', async () => {
    onImport();
    await choose('Guests.csv', FILE);
    await screen.findByRole('heading', { name: 'Which column means what' });
    expect(
      screen.getByText(
        '“Guests.csv” · 3 rows · 6 columns. We matched 5 by their headings; check them and decide the last one.',
      ),
    ).toBeTruthy();

    const next = screen.getByRole('button', { name: 'Decide the last column first' });
    fireEvent.click(next);
    expect(document.activeElement).toBe(
      screen.getByRole('combobox', { name: 'Means: Table pref' }),
    );
    expect(screen.getByRole('heading', { name: 'Which column means what' })).toBeTruthy();
  });

  it('fixes each row, then creates every decided row in one request', async () => {
    const sent = onImport({
      'POST /api/events/ev_1/guests/import': () =>
        json({ created: ['g_ada', 'g_tomas'], updated: 1 }, 201),
    });
    await toFixRows();

    const tomas = rowOf('Tomás Ruiz');
    expect(tomas.textContent).toContain(
      '“tomas@gmial.con” looks like a typo for “tomas@gmail.com”.',
    );
    fireEvent.click(within(tomas).getByRole('button', { name: 'Use “tomas@gmail.com”' }));
    expect(within(rowOf('Tomás Ruiz')).getByText('Email: tomas@gmail.com')).toBeTruthy();

    const emeka = rowOf('Emeka Obi');
    expect(emeka.textContent).toContain(
      'Emeka Obi is already on the list, with the same mobile number.',
    );
    fireEvent.click(within(emeka).getByRole('button', { name: 'Update their details' }));

    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    await screen.findByRole('heading', { name: 'Check it before anything is created' });
    expect(screen.getByText('2 guests will be created')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Create 2 guests' }));

    await screen.findByRole('heading', { name: '2 guests created' });
    const posted = sent.find((one) => one.line === 'POST /api/events/ev_1/guests/import');
    expect(posted?.body).toMatchObject({
      rows: [
        {
          row: 2,
          fullName: 'Adaeze Okafor',
          email: 'ada@mail.com',
          mobile: { countryCode: 'GB', number: '+447400123456' },
          companions: 1,
          needs: { allergies: [], diet: [], note: 'Window' },
          group: { id: 'grp_friends' },
        },
        { row: 3, fullName: 'Tomás Ruiz', email: 'tomas@gmail.com' },
        { row: 4, fullName: 'Emeka Obi', update: 'g_emeka' },
      ],
      fixed: 2,
      skipped: 0,
      dropped: 0,
      kept: 0,
      file: 'Guests.csv',
      read: 3,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Invite the new guests' }));
    await waitFor(() => expect(router?.state.location.pathname).toBe('/app/events/ev_1/messages'));
    expect(router?.state.location.state).toEqual({ write: 'chosen', ids: ['g_ada', 'g_tomas'] });
  });

  it('shows a phone as typed in the file, and the whole number once a code is added', async () => {
    onImport({});
    await choose(
      'Guests.csv',
      [
        'Name,Email,Mobile',
        'Adaeze Okafor,ada@mail.com,+44 7400 123456',
        'Bisi Adeyemi,,07400 123457',
        ',mystery@mail.com,+44 7400 100014',
      ].join('\n'),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Next · fix 2 rows' }));
    await screen.findByRole('heading', { name: '2 of 3 rows need a look' });

    expect(screen.getByText('mystery@mail.com · +44 7400 100014')).toBeTruthy();
    const bisi = within(rowOf('Bisi Adeyemi'));
    expect(bisi.getByText('Phone', { selector: '.gi-kind' })).toBeTruthy();
    expect(
      bisi.getByText('This number has no country code. Most numbers in this file start +44.'),
    ).toBeTruthy();
    fireEvent.click(bisi.getByRole('button', { name: 'Add +44' }));
    expect(bisi.getByText('Phone: +44 7400 123457')).toBeTruthy();
  });

  it('uses full country names with locale-specific articles in file length warnings', async () => {
    onImport();
    await choose(
      'Guests.csv',
      [
        'Name,Mobile',
        'Ada,+44 7700 90',
        'Bisi,+44 7400 123123 4567',
        'Chidi,+234 803 11',
        'Dami,+33 6 12',
        'Emeka,+1 202 555',
        'Folake,+31 6 12',
        'Gabi,+970 12',
        'Hana,+852 1234',
        'Ini,+853 12345',
      ].join('\n'),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Next · fix 9 rows' }));

    expect(
      await screen.findByText('This number is too short for the United Kingdom.'),
    ).toBeTruthy();
    expect(screen.getByText('This number is too long for the United Kingdom.')).toBeTruthy();
    expect(screen.getByText('This number is too short for the United States.')).toBeTruthy();
    expect(screen.getByText('This number is too short for the Netherlands.')).toBeTruthy();
    expect(screen.getByText('This number is too short for Nigeria.')).toBeTruthy();
    expect(screen.getByText('This number is too short for France.')).toBeTruthy();

    await act(() => i18next.changeLanguage('es'));
    try {
      expect(screen.getByText('Este número es demasiado corto para el Reino Unido.')).toBeTruthy();
      expect(screen.getByText('Este número es demasiado largo para el Reino Unido.')).toBeTruthy();
      expect(
        screen.getByText('Este número es demasiado corto para los Estados Unidos.'),
      ).toBeTruthy();
      expect(
        screen.getByText('Este número es demasiado corto para los Países Bajos.'),
      ).toBeTruthy();
      expect(
        screen.getByText('Este número es demasiado corto para los Territorios Palestinos.'),
      ).toBeTruthy();
      expect(
        screen.getByText('Este número es demasiado corto para la RAE de Hong Kong (China).'),
      ).toBeTruthy();
      expect(
        screen.getByText('Este número es demasiado corto para la RAE de Macao (China).'),
      ).toBeTruthy();
      expect(screen.getByText('Este número es demasiado corto para Nigeria.')).toBeTruthy();
      expect(screen.getByText('Este número es demasiado corto para Francia.')).toBeTruthy();

      await act(() => i18next.changeLanguage('fr'));
      expect(screen.getByText('Ce numéro est trop court pour ce pays : Royaume-Uni.')).toBeTruthy();

      await act(() => i18next.changeLanguage('pt'));
      expect(
        screen.getByText('Este número é demasiado curto para este país: Reino Unido.'),
      ).toBeTruthy();
    } finally {
      await act(() => i18next.changeLanguage('en'));
    }
  });

  it('uses bare Spanish country names when the browser returns them for file warnings', async () => {
    const engineOf = Intl.DisplayNames.prototype.of;
    const browserNames = new Map([
      ['PS', 'Palestina'],
      ['HK', 'Hong Kong'],
      ['MO', 'Macao'],
    ]);
    const displayName = vi.spyOn(Intl.DisplayNames.prototype, 'of').mockImplementation(function (
      this: Intl.DisplayNames,
      code,
    ) {
      return this.resolvedOptions().locale === 'es'
        ? (browserNames.get(String(code)) ?? engineOf.call(this, code))
        : engineOf.call(this, code);
    });
    try {
      onImport();
      await choose('Guests.csv', 'Name,Mobile\nGabi,+970 12\nHana,+852 1234\nIni,+853 12345');
      fireEvent.click(await screen.findByRole('button', { name: 'Next · fix 3 rows' }));
      await act(() => i18next.changeLanguage('es'));

      expect(
        await screen.findByText('Este número es demasiado corto para Palestina.'),
      ).toBeTruthy();
      expect(screen.getByText('Este número es demasiado corto para Hong Kong.')).toBeTruthy();
      expect(screen.getByText('Este número es demasiado corto para Macao.')).toBeTruthy();
    } finally {
      displayName.mockRestore();
      await act(() => i18next.changeLanguage('en'));
    }
  });

  it('with rows still open, sends nothing and puts focus on the first open row', async () => {
    const sent = onImport();
    await toFixRows();
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    await screen.findByRole('heading', { name: 'Check it before anything is created' });

    expect(screen.getByText('Decide them first, or keep them for later.')).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: 'Create 1 guest · 2 rows still to decide' }),
    );
    await screen.findByRole('heading', { name: '2 of 3 rows need a look' });
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Tomás Ruiz' })),
    );
    expect(sent.some((one) => one.line.startsWith('POST'))).toBe(false);
  });

  it('keeps the open rows on this device, reopens them from Import, and discards them when asked', async () => {
    onImport({
      'POST /api/events/ev_1/guests/import': () => json({ created: ['g_ada'], updated: 0 }, 201),
    });
    await toFixRows();
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Create the 1 decided row now, keep 2 for later',
      }),
    );
    await screen.findByRole('heading', { name: '1 guest created' });
    expect(screen.getByText(/^2 rows are kept on this device for 7 days/u)).toBeTruthy();
    cleanup();
    vi.restoreAllMocks();

    onImport();
    await screen.findByRole('heading', { name: '2 of 2 rows need a look' });
    expect(screen.getByText(/^Kept from “Guests\.csv” on /u)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Choose a different file' }));
    const ask = await screen.findByRole('alertdialog');
    expect(ask.textContent).toContain('Discard the 2 kept rows from “Guests.csv”?');
    expect(ask.textContent).toContain('The 1 guest created from it stays in Guests.');
    fireEvent.click(within(ask).getByRole('button', { name: 'Discard them and choose a file' }));

    await screen.findByRole('heading', { name: 'Import guests' });
    expect(window.localStorage.getItem('soirely:importKept:ev_1')).toBeNull();
  });

  it('reopens a row the API refused, with every other decision kept', async () => {
    onImport({
      'POST /api/events/ev_1/guests/import': () =>
        problem('validation_failed', 422, {
          violations: [
            { propertyPath: 'rows.2.email', message: 'Not an email.', code: 'validation_failed' },
          ],
        }),
    });
    await toFixRows();
    fireEvent.click(within(rowOf('Tomás Ruiz')).getByRole('button', { name: 'Leave empty' }));
    fireEvent.click(within(rowOf('Emeka Obi')).getByRole('button', { name: 'Skip this row' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create 2 guests' }));

    await screen.findByRole('heading', { name: '1 of 3 rows need a look' });
    expect(rowOf('Adaeze Okafor').textContent).toContain('This was not accepted');
    fireEvent.click(screen.getByRole('button', { name: /^Decided/u }));
    expect(within(rowOf('Emeka Obi')).getByText('Skipped · already on the list')).toBeTruthy();
  });

  it('undoes the fix the host chose on a field the API refused', async () => {
    onImport({
      'POST /api/events/ev_1/guests/import': () =>
        problem('validation_failed', 422, {
          violations: [
            { propertyPath: 'rows.3.mobile', message: 'Not a number.', code: 'validation_failed' },
          ],
        }),
    });
    await choose(
      'Guests.csv',
      [
        'Name,Email,Mobile',
        'Adaeze Okafor,ada@mail.com,+44 7400 123456',
        'Bisi Adeyemi,,07400 123457',
      ].join('\n'),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Next · fix 1 row' }));
    await screen.findByRole('heading', { name: '1 of 2 rows need a look' });
    fireEvent.click(within(rowOf('Bisi Adeyemi')).getByRole('button', { name: 'Add +44' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create 2 guests' }));

    await screen.findByRole('heading', { name: '1 of 2 rows need a look' });
    const bisi = rowOf('Bisi Adeyemi');
    expect(within(bisi).getByRole('button', { name: 'Add +44' })).toBeTruthy();
    expect(within(bisi).queryByText('Phone: +44 7400 123457')).toBeNull();
  });

  it('opens sc-3930’s refusal over the plan’s people per event, and Back returns to the import', async () => {
    onImport({
      'POST /api/events/ev_1/guests/import': () =>
        problem('plan_limit_reached', 403, {
          limit: 'guests_per_event',
          plan: 'free',
          used: 99,
          allowed: 100,
          adding: 3,
          organisationId: 'org_1',
        }),
    });
    await toFixRows();
    fireEvent.click(within(rowOf('Tomás Ruiz')).getByRole('button', { name: 'Leave empty' }));
    fireEvent.click(within(rowOf('Emeka Obi')).getByRole('button', { name: 'Skip this row' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create 2 guests' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain(
      'Nothing was imported. The file has 3 people, and this event has room for 1 more.',
    );
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Back to the import' }));
    });
    expect(
      screen.getByRole('heading', { name: 'Check it before anything is created' }),
    ).toBeTruthy();
  });

  it('opens sc-3937’s refusal while the organisation is read-only', async () => {
    onImport({
      'POST /api/events/ev_1/guests/import': () => problem('billing_read_only', 403),
    });
    await toFixRows();
    fireEvent.click(within(rowOf('Tomás Ruiz')).getByRole('button', { name: 'Leave empty' }));
    fireEvent.click(within(rowOf('Emeka Obi')).getByRole('button', { name: 'Skip this row' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create 2 guests' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain(
      'The file is kept, so you can import it once the payment is made.',
    );
    expect(within(dialog).getByRole('button', { name: 'Back to the import' })).toBeTruthy();
  });
});

describe('An import with nothing to create (sc-127304)', () => {
  const ON_LIST = ['Name,Mobile', 'Emeka Obi,+44 7400 123789'].join('\n');

  async function toCreate(name: string, text: string, fix: string): Promise<void> {
    await choose(name, text);
    fireEvent.click(await screen.findByRole('button', { name: fix }));
    await screen.findByRole('heading', { name: /rows? need/u });
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    await screen.findByRole('heading', { name: 'Check it before anything is created' });
  }

  it('says no heading matched, for several columns and for one', async () => {
    onImport();
    await choose('Guests.csv', ['Who,Where', 'Adaeze Okafor,Lagos'].join('\n'));
    expect(
      await screen.findByText(
        '“Guests.csv” · 1 row · 2 columns. None of the headings matched; decide what each column means.',
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await choose('Names.csv', ['Who', 'Adaeze Okafor'].join('\n'));
    expect(
      await screen.findByText(
        '“Names.csv” · 1 row · 1 column. Its heading didn’t match; decide what it means.',
      ),
    ).toBeTruthy();
  });

  it('keeps the matched count from when the file was read while the host changes the columns', async () => {
    onImport();
    await choose('Guests.csv', FILE);
    await screen.findByRole('heading', { name: 'Which column means what' });
    for (const heading of ['Name', 'Email', 'Mobile', 'Group', 'Plus ones'])
      fireEvent.change(screen.getByRole('combobox', { name: `Means: ${heading}` }), {
        target: { value: 'skip' },
      });

    expect(
      screen.getByText(
        '“Guests.csv” · 3 rows · 6 columns. We matched 5 by their headings; check them and decide the last one.',
      ),
    ).toBeTruthy();
  });

  it('reopens a kept import whose matched columns changed on Fix rows, with no way back to Columns', async () => {
    onImport({
      'POST /api/events/ev_1/guests/import': () => json({ created: ['g_ada'], updated: 0 }, 201),
    });
    await choose('Guests.csv', FILE);
    await screen.findByRole('heading', { name: 'Which column means what' });
    for (const [heading, meaning] of [
      ['Email', 'note'],
      ['Group', 'note'],
      ['Plus ones', 'skip'],
      ['Table pref', 'note'],
    ])
      fireEvent.change(screen.getByRole('combobox', { name: `Means: ${heading}` }), {
        target: { value: meaning },
      });
    fireEvent.click(await screen.findByRole('button', { name: /^Next · fix/u }));
    await screen.findByRole('heading', { name: /rows? need a look/u });
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    fireEvent.click(await screen.findByRole('button', { name: /keep \d+ for later$/u }));
    await screen.findByRole('heading', { name: '1 guest created' });
    cleanup();
    vi.restoreAllMocks();

    onImport();
    await screen.findByRole('heading', { name: /rows? need a look/u });
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    expect(screen.queryByText(/headings? didn’t match|None of the headings matched/u)).toBeNull();
  });

  it('goes from Columns straight to Create when no row needs a look', async () => {
    onImport();
    await choose(
      'Guests.csv',
      ['Name,Email', 'Adaeze Okafor,ada@mail.com', 'Bisi Adeyemi,bisi@mail.com'].join('\n'),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Next · check and create' }));

    await screen.findByRole('heading', { name: 'Check it before anything is created' });
    expect(screen.getByRole('list', { name: 'Import steps' }).textContent).toContain(
      'Fix rows, done',
    );
    expect(screen.getByText('Every row is decided.')).toBeTruthy();
    expect(screen.queryByText(/rows? decided$/u)).toBeNull();
    expect(screen.getByRole('button', { name: 'Create 2 guests' })).toBeTruthy();
  });

  it('offers no keep-for-later while nothing decided would be created', async () => {
    const sent = onImport();
    await toCreate(
      'Guests.csv',
      ['Name,Email', 'Tomás Ruiz,tomas@gmial.con', ',mystery@mail.com'].join('\n'),
      'Next · fix 2 rows',
    );

    expect(screen.getByText('Decide them first.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /keep .* for later/u })).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: 'Create 0 guests · 2 rows still to decide' }),
    );
    await screen.findByRole('heading', { name: '2 of 2 rows need a look' });
    expect(sent.some((one) => one.line.startsWith('POST'))).toBe(false);
  });

  async function decideThenCreate(name: string, text: string, fix: string, as: string) {
    await choose(name, text);
    fireEvent.click(await screen.findByRole('button', { name: fix }));
    await screen.findByRole('heading', { name: /rows need a look/u });
    fireEvent.click(within(rowOf('Emeka Obi')).getByRole('button', { name: as }));
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    await screen.findByRole('heading', { name: 'Check it before anything is created' });
  }

  it('says Update when the file only updates guests, and the page after it says updated', async () => {
    let answer: (response: Response) => void = () => undefined;
    onImport({
      'POST /api/events/ev_1/guests/import': () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    });
    await decideThenCreate('Guests.csv', ON_LIST, 'Next · fix 1 row', 'Update their details');

    expect(screen.queryByText(/^Nobody is invited by importing/u)).toBeNull();
    expect(screen.getByText('Every row is decided.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Update 1 guest' }));
    expect(await screen.findByText('Updating…')).toBeTruthy();
    await act(async () => {
      answer(json({ created: [], updated: 1 }, 201));
    });

    await screen.findByRole('heading', { name: '1 guest updated' });
    expect(
      screen.getByText(
        'Their details are updated in Guests. 0 skipped as already on the list. 0 rows dropped.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'See them in Guests' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Invite the new guests' })).toBeNull();
  });

  it('counts the rows decided as updates when the server finds nothing to change', async () => {
    onImport({
      'POST /api/events/ev_1/guests/import': () => json({ created: [], updated: 0 }, 201),
    });
    await decideThenCreate('Guests.csv', ON_LIST, 'Next · fix 1 row', 'Update their details');
    fireEvent.click(screen.getByRole('button', { name: 'Update 1 guest' }));

    await screen.findByRole('heading', { name: '1 guest updated' });
  });

  it('says nothing was updated when an update fails', async () => {
    onImport({ 'POST /api/events/ev_1/guests/import': () => json({}, 500) });
    await decideThenCreate('Guests.csv', ON_LIST, 'Next · fix 1 row', 'Update their details');
    fireEvent.click(screen.getByRole('button', { name: 'Update 1 guest' }));

    expect((await screen.findByRole('alert')).textContent).toBe('Nothing was updated. Try again.');
  });

  it('with rows open and only updates decided, says Update and offers no keep-for-later', async () => {
    const sent = onImport();
    await decideThenCreate(
      'Guests.csv',
      [ON_LIST, ',+44 7400 123456'].join('\n'),
      'Next · fix 2 rows',
      'Update their details',
    );

    expect(screen.getByText('Decide it first.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /keep .* for later/u })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Update 1 guest · 1 row still to decide' }));
    await screen.findByRole('heading', { name: /rows need a look/u });
    expect(sent.some((one) => one.line.startsWith('POST'))).toBe(false);
  });

  it('offers no button that adds nothing, sends nothing and clears the kept rows', async () => {
    onImport({
      'POST /api/events/ev_1/guests/import': () => json({ created: ['g_ada'], updated: 0 }, 201),
    });
    await toCreate(
      'Guests.csv',
      [ON_LIST, 'Adaeze Okafor,+44 7400 123456'].join('\n'),
      'Next · fix 1 row',
    );
    expect(screen.getByText('Decide it first, or keep it for later.')).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: 'Create the 1 decided row now, keep 1 for later' }),
    );
    await screen.findByRole('heading', { name: '1 guest created' });
    cleanup();
    vi.restoreAllMocks();

    const sent = onImport();
    await screen.findByRole('heading', { name: '1 of 1 rows need a look' });
    fireEvent.click(within(rowOf('Emeka Obi')).getByRole('button', { name: 'Skip this row' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    await screen.findByRole('heading', { name: 'Check it before anything is created' });

    expect(screen.getByText('Nothing in this file will be added.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Create/u })).toBeNull();
    expect(screen.queryByText(/^Nobody is invited by importing/u)).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Change: 1 already on the list · skipped' }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'See them in Guests' }));

    await waitFor(() => expect(router?.state.location.pathname).toBe('/app/events/ev_1/guests'));
    expect(sent.some((one) => one.line.startsWith('POST'))).toBe(false);
    expect(window.localStorage.getItem('soirely:importKept:ev_1')).toBeNull();
    await act(async () => {
      await router?.navigate('/app/events/ev_1/guests/import');
    });
    expect(await screen.findByRole('heading', { name: 'Import guests' })).toBeTruthy();
  });
});

function refusing(...violations: { propertyPath: string; message: string }[]): Answer {
  return () =>
    problem('validation_failed', 422, {
      violations: violations.map((one) => ({ ...one, code: 'validation_failed' })),
    });
}

async function decide(text: string, fix: string, updates: string[]): Promise<void> {
  await choose('Guests.csv', text);
  fireEvent.click(await screen.findByRole('button', { name: fix }));
  await screen.findByRole('heading', { name: /rows? need a look/u });
  for (const name of updates) {
    fireEvent.click(within(rowOf(name)).getByRole('button', { name: 'Update their details' }));
  }
  fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
  await screen.findByRole('heading', { name: 'Check it before anything is created' });
}

describe('A refused import says which verb was pressed (sc-128457)', () => {
  const CHIOMA = { ...EMEKA, id: 'g_chioma', fullName: 'Chioma Eze', mobile: '+447400123790' };
  const BOTH_ON_LIST = [
    'Name,Mobile',
    'Emeka Obi,+44 7400 123789',
    'Chioma Eze,+44 7400 123790',
  ].join('\n');

  function said(): string {
    return (
      screen
        .getAllByRole('status')
        .map((one) => one.textContent ?? '')
        .find((text) => text.includes('not accepted')) ?? ''
    );
  }

  it('says nothing was updated when one row of an update is refused', async () => {
    onImport({
      'POST /api/events/ev_1/guests/import': refusing({
        propertyPath: 'rows.2.mobile',
        message: 'Not a mobile number.',
      }),
    });
    await decide(['Name,Mobile', 'Emeka Obi,+44 7400 123789'].join('\n'), 'Next · fix 1 row', [
      'Emeka Obi',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Update 1 guest' }));

    await screen.findByRole('heading', { name: '1 of 1 rows need a look' });
    expect(said()).toBe('Row 2 was not accepted, so nothing was updated. It is open in Fix rows.');
  });

  it('says nothing was updated when several rows of an update are refused', async () => {
    onImport({
      'GET /api/events/ev_1/guests': () =>
        json({ ...LIST, guests: [EMEKA, CHIOMA], counts: { people: 2, guests: 2, companions: 0 } }),
      'POST /api/events/ev_1/guests/import': refusing(
        { propertyPath: 'rows.2.mobile', message: 'Not a mobile number.' },
        { propertyPath: 'rows.3.mobile', message: 'Not a mobile number.' },
      ),
    });
    await decide(BOTH_ON_LIST, 'Next · fix 2 rows', ['Emeka Obi', 'Chioma Eze']);
    fireEvent.click(screen.getByRole('button', { name: 'Update 2 guests' }));

    await screen.findByRole('heading', { name: '2 of 2 rows need a look' });
    expect(said()).toBe(
      'Rows 2, 3 were not accepted, so nothing was updated. They are open in Fix rows.',
    );
  });

  it('says nothing was updated when the guest to update was deleted after the file was read', async () => {
    onImport({
      'POST /api/events/ev_1/guests/import': refusing({
        propertyPath: 'rows.2.update',
        message: 'validation.guest_import_update_gone',
      }),
    });
    await decide(['Name,Mobile', 'Emeka Obi,+44 7400 123789'].join('\n'), 'Next · fix 1 row', [
      'Emeka Obi',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Update 1 guest' }));

    await waitFor(() => expect(said()).not.toBe(''));
    expect(said()).toBe('Row 2 was not accepted, so nothing was updated. It is open in Fix rows.');
  });

  it('keeps created for a file that creates and updates, though the button then reads Update', async () => {
    onImport({
      'POST /api/events/ev_1/guests/import': refusing({
        propertyPath: 'rows.3.mobile',
        message: 'Not a mobile number.',
      }),
    });
    await decide(
      ['Name,Mobile', 'Emeka Obi,+44 7400 123789', 'Adaeze Okafor,+44 7400 123456'].join('\n'),
      'Next · fix 1 row',
      ['Emeka Obi'],
    );
    fireEvent.click(screen.getByRole('button', { name: 'Create 1 guest' }));

    await screen.findByRole('heading', { name: '1 of 2 rows need a look' });
    expect(said()).toBe('Row 3 was not accepted, so nothing was created. It is open in Fix rows.');
    fireEvent.click(screen.getByRole('button', { name: /^Decided/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    expect(
      await screen.findByRole('button', { name: 'Update 1 guest · 1 row still to decide' }),
    ).toBeTruthy();
  });

  it('keeps created for a create-only file refused on a row', async () => {
    onImport({
      'POST /api/events/ev_1/guests/import': refusing({
        propertyPath: 'rows.2.email',
        message: 'Not an email.',
      }),
    });
    await choose('Guests.csv', ['Name,Email', 'Adaeze Okafor,ada@mail.com'].join('\n'));
    fireEvent.click(await screen.findByRole('button', { name: /^Next/u }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create 1 guest' }));

    await screen.findByRole('heading', { name: '1 of 1 rows need a look' });
    expect(said()).toBe('Row 2 was not accepted, so nothing was created. It is open in Fix rows.');
  });
});

describe('A row refused on a value says the pressed button’s verb (sc-130913)', () => {
  const sentence = (verb: string) =>
    `This was not accepted when the guests were ${verb}. Change it here, or drop the row.`;
  const refusedMobile = (row: number) =>
    refusing({ propertyPath: `rows.${row}.mobile`, message: 'Not a mobile number.' });

  it('says updated on a row of an update-only file refused on its mobile', async () => {
    onImport({ 'POST /api/events/ev_1/guests/import': refusedMobile(2) });
    await decide(['Name,Mobile', 'Emeka Obi,+44 7400 123789'].join('\n'), 'Next · fix 1 row', [
      'Emeka Obi',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Update 1 guest' }));

    await screen.findByRole('heading', { name: '1 of 1 rows need a look' });
    expect(rowOf('Emeka Obi').textContent).toContain(sentence('updated'));
  });

  it('says created on a row of a create-only file refused on its mobile', async () => {
    onImport({ 'POST /api/events/ev_1/guests/import': refusedMobile(2) });
    await choose('Guests.csv', ['Name,Mobile', 'Adaeze Okafor,+44 7400 123456'].join('\n'));
    fireEvent.click(await screen.findByRole('button', { name: /^Next/u }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create 1 guest' }));

    await screen.findByRole('heading', { name: '1 of 1 rows need a look' });
    expect(rowOf('Adaeze Okafor').textContent).toContain(sentence('created'));
  });

  it('says created on a row decided as Update their details when Create was pressed', async () => {
    onImport({ 'POST /api/events/ev_1/guests/import': refusedMobile(2) });
    await decide(
      ['Name,Mobile', 'Emeka Obi,+44 7400 123789', 'Adaeze Okafor,+44 7400 123456'].join('\n'),
      'Next · fix 1 row',
      ['Emeka Obi'],
    );
    fireEvent.click(screen.getByRole('button', { name: 'Create 1 guest' }));

    await screen.findByRole('heading', { name: '1 of 2 rows need a look' });
    expect(rowOf('Emeka Obi').textContent).toContain(sentence('created'));
  });

  it('takes the verb of the later press when the rows reopen again', async () => {
    let presses = 0;
    onImport({
      'POST /api/events/ev_1/guests/import': (...args) =>
        refusedMobile(++presses === 1 ? 3 : 2)(...args),
    });
    await decide(
      ['Name,Mobile', 'Emeka Obi,+44 7400 123789', 'Adaeze Okafor,+44 7400 123456'].join('\n'),
      'Next · fix 1 row',
      ['Emeka Obi'],
    );
    fireEvent.click(screen.getByRole('button', { name: 'Create 1 guest' }));
    await screen.findByRole('heading', { name: '1 of 2 rows need a look' });
    expect(rowOf('Adaeze Okafor').textContent).toContain(sentence('created'));

    fireEvent.click(within(rowOf('Adaeze Okafor')).getByRole('button', { name: 'Drop this row' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Update 1 guest' }));

    await waitFor(() => expect(rowOf('Emeka Obi').textContent).toContain(sentence('updated')));
  });
});

describe('A refused row the host decided stays decided through a later refusal (sc-132259)', () => {
  const MIXED = [
    'Name,Mobile',
    'Emeka Obi,+44 7400 123789',
    'Adaeze Okafor,+44 7400 123456',
    'Bisi Adeyemi,+44 7400 654321',
  ].join('\n');
  const sentence = (verb: string) =>
    `This was not accepted when the guests were ${verb}. Change it here, or drop the row.`;

  function inTurn(first: Answer, ...rest: Answer[]): Answer {
    const answers = [first, ...rest];
    let press = 0;

    return (body) => (answers[press++] ?? answers.at(-1) ?? first)(body);
  }

  const mobiles = (...rows: number[]) =>
    refusing(
      ...rows.map((row) => ({ propertyPath: `rows.${row}.mobile`, message: 'Not a number.' })),
    );
  const done = () => json({ created: ['g_ada', 'g_bisi'], updated: 1 }, 201);

  function posted(sent: { line: string; body: unknown }[]): unknown {
    return sent.filter((one) => one.line === 'POST /api/events/ev_1/guests/import').at(-1)?.body;
  }

  async function refusedTwice(fix: string): Promise<void> {
    await decide(MIXED, 'Next · fix 1 row', ['Emeka Obi']);
    fireEvent.click(screen.getByRole('button', { name: 'Create 2 guests' }));
    await screen.findByRole('heading', { name: '2 of 3 rows need a look' });
    for (const name of ['Adaeze Okafor', 'Bisi Adeyemi']) {
      fireEvent.click(within(rowOf(name)).getByRole('button', { name: fix }));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    fireEvent.click(
      await screen.findByRole('button', {
        name: fix === 'Drop this row' ? 'Update 1 guest' : 'Create 2 guests',
      }),
    );
    const verb = fix === 'Drop this row' ? 'updated' : 'created';
    await waitFor(() => expect(rowOf('Emeka Obi').textContent).toContain(sentence(verb)));
  }

  it('keeps two dropped rows dropped, sends neither and counts them dropped', async () => {
    const sent = onImport({
      'POST /api/events/ev_1/guests/import': inTurn(mobiles(3, 4), mobiles(2), () =>
        json({ created: [], updated: 1 }, 201),
      ),
    });
    await refusedTwice('Drop this row');

    fireEvent.click(screen.getByRole('button', { name: /^Decided/u }));
    for (const name of ['Adaeze Okafor', 'Bisi Adeyemi']) {
      const row = rowOf(name);
      expect(within(row).getByText('Dropped · not created')).toBeTruthy();
      expect(within(row).getByRole('button', { name: 'Undo' })).toBeTruthy();
      expect(row.textContent).toContain(sentence('created'));
    }

    fireEvent.click(screen.getByRole('button', { name: /^Still to decide/u }));
    fireEvent.click(within(rowOf('Emeka Obi')).getByRole('button', { name: 'Leave empty' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    await screen.findByRole('heading', { name: 'Check it before anything is created' });
    expect(screen.getByText('2 rows dropped')).toBeTruthy();
    expect(screen.getByText('0 guests will be created')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Update 1 guest' }));

    await screen.findByRole('heading', { name: '1 guest updated' });
    expect(posted(sent)).toMatchObject({
      rows: [{ row: 2, update: 'g_emeka', mobile: null }],
      dropped: 2,
    });
  });

  it('keeps two rows left empty, and sends both without the mobile', async () => {
    const sent = onImport({
      'POST /api/events/ev_1/guests/import': inTurn(mobiles(3, 4), mobiles(2), done),
    });
    await refusedTwice('Leave empty');

    fireEvent.click(screen.getByRole('button', { name: /^Decided/u }));
    for (const name of ['Adaeze Okafor', 'Bisi Adeyemi']) {
      expect(within(rowOf(name)).getByText('Phone left empty')).toBeTruthy();
    }

    fireEvent.click(screen.getByRole('button', { name: /^Still to decide/u }));
    fireEvent.click(within(rowOf('Emeka Obi')).getByRole('button', { name: 'Leave empty' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create 2 guests' }));

    await screen.findByRole('heading', { name: '2 guests created' });
    expect(posted(sent)).toMatchObject({
      rows: [
        { row: 2, update: 'g_emeka', mobile: null },
        { row: 3, fullName: 'Adaeze Okafor', mobile: null },
        { row: 4, fullName: 'Bisi Adeyemi', mobile: null },
      ],
      dropped: 0,
    });
  });

  it('keeps both refusals of a row refused on its mobile and then its email, and Undo reopens one', async () => {
    onImport({
      'POST /api/events/ev_1/guests/import': inTurn(
        mobiles(2),
        refusing({ propertyPath: 'rows.2.email', message: 'Not an email.' }),
      ),
    });
    await choose(
      'Guests.csv',
      ['Name,Email,Mobile', 'Adaeze Okafor,ada@mail.com,+44 7400 123456'].join('\n'),
    );
    fireEvent.click(await screen.findByRole('button', { name: /^Next/u }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create 1 guest' }));
    await screen.findByRole('heading', { name: '1 of 1 rows need a look' });
    fireEvent.click(within(rowOf('Adaeze Okafor')).getByRole('button', { name: 'Leave empty' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create 1 guest' }));

    await waitFor(() =>
      expect(document.querySelector('[data-problem="2:refused:email"]')).not.toBeNull(),
    );
    fireEvent.click(screen.getByRole('button', { name: /^Decided/u }));
    const mobile = document.querySelector<HTMLElement>('[data-problem="2:refused:mobile"]');
    expect(mobile?.textContent).toContain('Phone left empty');

    fireEvent.click(within(mobile as HTMLElement).getByRole('button', { name: 'Undo' }));
    fireEvent.click(screen.getByRole('button', { name: /^Still to decide/u }));
    expect(document.querySelector('[data-problem="2:refused:mobile"]')).not.toBeNull();
    expect(document.querySelector('[data-problem="2:refused:email"]')).not.toBeNull();
  });

  it('keeps a refused row left undecided open after a later refusal', async () => {
    onImport({
      'POST /api/events/ev_1/guests/import': inTurn(mobiles(3), mobiles(2)),
    });
    await decide(MIXED, 'Next · fix 1 row', ['Emeka Obi']);
    fireEvent.click(screen.getByRole('button', { name: 'Create 2 guests' }));
    await screen.findByRole('heading', { name: '1 of 3 rows need a look' });
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Create the 1 decided row now, keep 1 for later',
      }),
    );

    await waitFor(() => expect(rowOf('Emeka Obi').textContent).toContain(sentence('created')));
    expect(screen.getByRole('heading', { name: '2 of 3 rows need a look' })).toBeTruthy();
    expect(rowOf('Adaeze Okafor').textContent).toContain(sentence('created'));
    expect(within(rowOf('Adaeze Okafor')).getByText('Not accepted')).toBeTruthy();
  });

  it('starts a newly chosen file with no refusals', async () => {
    onImport({ 'POST /api/events/ev_1/guests/import': mobiles(2) });
    const file = ['Name,Mobile', 'Adaeze Okafor,+44 7400 123456'].join('\n');
    await choose('Guests.csv', file);
    fireEvent.click(await screen.findByRole('button', { name: /^Next/u }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create 1 guest' }));
    await screen.findByRole('heading', { name: '1 of 1 rows need a look' });

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Back' }));
    await choose('Guests.csv', file);
    fireEvent.click(await screen.findByRole('button', { name: /^Next/u }));

    expect(await screen.findByRole('button', { name: 'Create 1 guest' })).toBeTruthy();
    expect(screen.queryByText('Not accepted')).toBeNull();
  });
});

describe('A row whose guest was deleted before Update reopens to decide (sc-129650)', () => {
  const CHIOMA = { ...EMEKA, id: 'g_chioma', fullName: 'Chioma Eze', mobile: '+447400123790' };
  const EMEKA_ROW = ['Name,Mobile', 'Emeka Obi,+44 7400 123789'].join('\n');

  function listOf(...guests: (typeof EMEKA)[]): Response {
    return json({
      ...LIST,
      guests,
      counts: { people: guests.length, guests: guests.length, companions: 0 },
    });
  }

  function goneOnce(...rows: number[]): Answer {
    let refused = false;

    return () => {
      if (refused) return json({ created: ['g_new'], updated: 0 }, 201);
      refused = true;

      return problem('validation_failed', 422, {
        violations: rows.map((row) => ({
          propertyPath: `rows.${row}.update`,
          message: 'validation.guest_import_update_gone',
          code: 'validation_failed',
        })),
      });
    };
  }

  function reloading(...lists: (typeof EMEKA)[][]): Answer {
    let at = 0;

    return () => listOf(...(lists[Math.min(at++, lists.length - 1)] ?? []));
  }

  async function updateAll(text: string, fix: string, updates: string[], press: string) {
    await choose('Guests.csv', text);
    fireEvent.click(await screen.findByRole('button', { name: fix }));
    await screen.findByRole('heading', { name: /rows? need a look/u });
    for (const name of updates) {
      fireEvent.click(within(rowOf(name)).getByRole('button', { name: 'Update their details' }));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    await screen.findByRole('heading', { name: 'Check it before anything is created' });
    fireEvent.click(screen.getByRole('button', { name: press }));
  }

  function pressed(name: string): boolean {
    return screen.getByRole('button', { name: new RegExp(`^${name}`, 'u') }).ariaPressed === 'true';
  }

  it('reopens a row matching nobody as Not accepted, with Add as a new guest and Drop this row', async () => {
    onImport({
      'GET /api/events/ev_1/guests': reloading([EMEKA], []),
      'POST /api/events/ev_1/guests/import': goneOnce(2),
    });
    await updateAll(EMEKA_ROW, 'Next · fix 1 row', ['Emeka Obi'], 'Update 1 guest');

    await waitFor(() =>
      expect(within(rowOf('Emeka Obi')).queryByText('Not accepted')).not.toBeNull(),
    );
    const row = rowOf('Emeka Obi');
    expect(pressed('Still to decide')).toBe(true);
    expect(
      within(row).getByText(
        'Emeka Obi is no longer on the list, so there is nobody to update. Add them as a new guest, or drop the row.',
      ),
    ).toBeTruthy();
    expect(within(row).getByText('+44 7400 123789')).toBeTruthy();
    expect(
      within(row)
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Add as a new guest', 'Drop this row']);
    await waitFor(() =>
      expect(document.activeElement).toBe(within(row).getByRole('heading', { level: 3 })),
    );
  });

  it('reopens the row though the reloaded list still holds the deleted guest', async () => {
    onImport({ 'POST /api/events/ev_1/guests/import': goneOnce(2) });
    await updateAll(EMEKA_ROW, 'Next · fix 1 row', ['Emeka Obi'], 'Update 1 guest');

    await waitFor(() =>
      expect(within(rowOf('Emeka Obi')).queryByText('Not accepted')).not.toBeNull(),
    );
    expect(screen.queryByRole('button', { name: 'Update their details' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Skip this row' })).toBeNull();
  });

  it('sends a row added as a new guest without an update, counted in Create', async () => {
    const sent = onImport({
      'GET /api/events/ev_1/guests': reloading([EMEKA], []),
      'POST /api/events/ev_1/guests/import': goneOnce(2),
    });
    await updateAll(EMEKA_ROW, 'Next · fix 1 row', ['Emeka Obi'], 'Update 1 guest');
    fireEvent.click(await screen.findByRole('button', { name: 'Add as a new guest' }));
    fireEvent.click(screen.getByRole('button', { name: /^Decided/u }));

    expect(
      within(rowOf('Emeka Obi')).getByText('Added as a new guest, with the file’s details'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create 1 guest' }));

    await screen.findByRole('heading', { name: '1 guest created' });
    const posts = sent.filter((one) => one.line === 'POST /api/events/ev_1/guests/import');
    expect(posts).toHaveLength(2);
    expect(posts[1]?.body).toMatchObject({ rows: [{ fullName: 'Emeka Obi' }] });
    expect(JSON.stringify(posts[1]?.body)).not.toContain('"update"');
  });

  it('leaves a dropped row out', async () => {
    onImport({
      'GET /api/events/ev_1/guests': reloading([EMEKA], []),
      'POST /api/events/ev_1/guests/import': goneOnce(2),
    });
    await updateAll(EMEKA_ROW, 'Next · fix 1 row', ['Emeka Obi'], 'Update 1 guest');
    fireEvent.click(await screen.findByRole('button', { name: 'Drop this row' }));
    fireEvent.click(screen.getByRole('button', { name: /^Decided/u }));

    expect(within(rowOf('Emeka Obi')).getByText('Dropped · not created')).toBeTruthy();
    expect(within(rowOf('Emeka Obi')).getByRole('button', { name: 'Undo' })).toBeTruthy();
  });

  it('asks again when another guest on the reloaded list has their number', async () => {
    const ADA = { ...EMEKA, id: 'g_ada', fullName: 'Ada Okafor' };
    onImport({
      'GET /api/events/ev_1/guests': reloading([EMEKA], [ADA]),
      'POST /api/events/ev_1/guests/import': goneOnce(2),
    });
    await updateAll(EMEKA_ROW, 'Next · fix 1 row', ['Emeka Obi'], 'Update 1 guest');

    await waitFor(() =>
      expect(
        within(rowOf('Emeka Obi')).queryByText(
          'Ada Okafor is already on the list, with the same mobile number.',
        ),
      ).not.toBeNull(),
    );
    const row = rowOf('Emeka Obi');
    expect(within(row).getByText('Already on the list')).toBeTruthy();
    expect(
      within(row)
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Skip this row', 'Update their details', 'Drop this row']);
    await waitFor(() =>
      expect(document.activeElement).toBe(within(row).getByRole('heading', { level: 3 })),
    );
  });

  it('shows the file’s dietary needs in the file, as Already on the list does', async () => {
    onImport({
      'GET /api/events/ev_1/guests': reloading([EMEKA], []),
      'POST /api/events/ev_1/guests/import': goneOnce(2),
    });
    await updateAll(
      ['Name,Mobile,Dietary', 'Emeka Obi,+44 7400 123789,Vegetarian'].join('\n'),
      'Next · fix 1 row',
      ['Emeka Obi'],
      'Update 1 guest',
    );

    await waitFor(() =>
      expect(within(rowOf('Emeka Obi')).queryByText('Not accepted')).not.toBeNull(),
    );
    expect(within(rowOf('Emeka Obi')).getByText('+44 7400 123789 · Vegetarian')).toBeTruthy();
  });

  it('reopens two rows refused at once, each as the reloaded list has it, with focus on the first', async () => {
    const ADA = { ...CHIOMA, id: 'g_ada', fullName: 'Ada Okafor' };
    onImport({
      'GET /api/events/ev_1/guests': reloading([EMEKA, CHIOMA], [ADA]),
      'POST /api/events/ev_1/guests/import': goneOnce(2, 3),
    });
    await updateAll(
      ['Name,Mobile', 'Emeka Obi,+44 7400 123789', 'Chioma Eze,+44 7400 123790'].join('\n'),
      'Next · fix 2 rows',
      ['Emeka Obi', 'Chioma Eze'],
      'Update 2 guests',
    );

    await waitFor(() =>
      expect(
        within(rowOf('Chioma Eze')).queryByText(
          'Ada Okafor is already on the list, with the same mobile number.',
        ),
      ).not.toBeNull(),
    );
    expect(pressed('Still to decide')).toBe(true);
    expect(within(rowOf('Chioma Eze')).getByText('Already on the list')).toBeTruthy();
    expect(within(rowOf('Emeka Obi')).getByText('Not accepted')).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(rowOf('Emeka Obi')).getByRole('heading', { level: 3 }),
      ),
    );
  });

  it('reopens only the refused row of a file that creates 1 and updates 2', async () => {
    onImport({
      'GET /api/events/ev_1/guests': reloading([EMEKA, CHIOMA], [CHIOMA]),
      'POST /api/events/ev_1/guests/import': goneOnce(2),
    });
    await updateAll(
      [
        'Name,Mobile',
        'Emeka Obi,+44 7400 123789',
        'Chioma Eze,+44 7400 123790',
        'Adaeze Okafor,+44 7400 123456',
      ].join('\n'),
      'Next · fix 2 rows',
      ['Emeka Obi', 'Chioma Eze'],
      'Create 1 guest',
    );

    await waitFor(() =>
      expect(within(rowOf('Emeka Obi')).queryByText('Not accepted')).not.toBeNull(),
    );
    expect(screen.queryByRole('heading', { name: 'Chioma Eze', level: 3 })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Decided/u }));
    expect(
      within(rowOf('Chioma Eze')).getByText('Their details are updated from the file'),
    ).toBeTruthy();
  });
});

describe('The import writes its numbers as the shown language does (sc-127187)', () => {
  async function inPortuguese(check: () => Promise<void>): Promise<void> {
    await act(() => i18next.changeLanguage('pt'));
    try {
      await check();
    } finally {
      await act(() => i18next.changeLanguage('en'));
    }
  }

  it('counts 4999 to be created as 4999 in Portuguese', async () => {
    onImport();
    await choose(
      'Guests.csv',
      ['Name', ...Array.from({ length: 4999 }, (_, at) => `Guest ${at + 1}`)].join('\n'),
    );
    await screen.findByRole('heading', { name: 'Which column means what' });

    await inPortuguese(async () => {
      await waitFor(() =>
        expect(document.querySelector('.gi-will-count')?.textContent).toBe('4999'),
      );
    });
  });

  it('writes the size of a file over 5 MB as 1300 MB in Portuguese', async () => {
    onImport();
    await screen.findByRole('heading', { name: 'Import guests' });

    await inPortuguese(async () => {
      const big = new File(['x'], 'big.csv');
      Object.defineProperty(big, 'size', { value: 1300 * 1024 * 1024 });
      fireEvent.change(screen.getByTestId('import-file'), { target: { files: [big] } });

      expect((await screen.findByRole('alert')).textContent).toContain('«big.csv» tem 1300 MB');
    });
  });
});

describe('A press whose answer is lost creates its guests once (sc-127254)', () => {
  const LOST =
    'We cannot tell whether the guests were created. Try again without changing anything: nobody will be created twice.';

  function inTurn(...answers: Answer[]): Answer {
    let pressed = 0;
    return (body) => {
      const answer = answers[Math.min(pressed, answers.length - 1)];
      pressed += 1;
      return answer == null ? json({}, 500) : answer(body);
    };
  }

  function keysSent(sent: { line: string; key: string | null }[]): (string | null)[] {
    return sent
      .filter((one) => one.line === 'POST /api/events/ev_1/guests/import')
      .map((one) => one.key);
  }

  async function toCreateTwo(): Promise<void> {
    await toFixRows();
    fireEvent.click(
      within(rowOf('Tomás Ruiz')).getByRole('button', { name: 'Use “tomas@gmail.com”' }),
    );
    fireEvent.click(
      within(rowOf('Emeka Obi')).getByRole('button', { name: 'Update their details' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    await screen.findByRole('heading', { name: 'Check it before anything is created' });
  }

  it('says it cannot tell after a lost answer, and the press again sends the same key and ends on created', async () => {
    const sent = onImport({
      'POST /api/events/ev_1/guests/import': inTurn(
        () => Promise.reject(new TypeError('Failed to fetch')),
        () => json({ created: ['g_ada', 'g_tomas'], updated: 1 }, 201),
      ),
    });
    await toCreateTwo();

    fireEvent.click(screen.getByRole('button', { name: 'Create 2 guests' }));
    expect((await screen.findByRole('alert')).textContent).toBe(LOST);
    expect(screen.queryByText('Nothing was created. Try again.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Create 2 guests' }));

    await screen.findByRole('heading', { name: '2 guests created' });
    const [first, second] = keysSent(sent);
    expect(first).toMatch(/^\S+$/u);
    expect(second).toBe(first);
  });

  it('keeps one key through a 504 and a 409 to the 201 that ends on created', async () => {
    const sent = onImport({
      'POST /api/events/ev_1/guests/import': inTurn(
        () => json({}, 504),
        () => problem('conflict', 409),
        () => json({ created: ['g_ada', 'g_tomas'], updated: 1 }, 201),
      ),
    });
    await toCreateTwo();

    fireEvent.click(screen.getByRole('button', { name: 'Create 2 guests' }));
    expect((await screen.findByRole('alert')).textContent).toBe(LOST);
    fireEvent.click(screen.getByRole('button', { name: 'Create 2 guests' }));
    await waitFor(() => expect(keysSent(sent)).toHaveLength(2));
    expect((await screen.findByRole('alert')).textContent).toBe(LOST);
    fireEvent.click(screen.getByRole('button', { name: 'Create 2 guests' }));
    await screen.findByRole('heading', { name: '2 guests created' });

    expect(new Set(keysSent(sent)).size).toBe(1);
  });

  it('sends a new key on the press after a 403, with nothing changed', async () => {
    const sent = onImport({
      'POST /api/events/ev_1/guests/import': inTurn(
        () =>
          problem('plan_limit_reached', 403, {
            limit: 'guests_per_event',
            plan: 'free',
            used: 99,
            allowed: 100,
            adding: 2,
            organisationId: 'org_1',
          }),
        () => json({ created: ['g_ada', 'g_tomas'], updated: 1 }, 201),
      ),
    });
    await toCreateTwo();

    fireEvent.click(screen.getByRole('button', { name: 'Create 2 guests' }));
    const dialog = await screen.findByRole('dialog');
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Back to the import' }));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create 2 guests' }));
    await screen.findByRole('heading', { name: '2 guests created' });

    const [first, second] = keysSent(sent);
    expect(first).toMatch(/^\S+$/u);
    expect(second).not.toBe(first);
  });

  it('sends a new key on the press after a 422 that reopens no row, with nothing changed', async () => {
    const sent = onImport({
      'POST /api/events/ev_1/guests/import': inTurn(
        () => problem('idempotency_key_reused', 422),
        () => json({ created: ['g_ada', 'g_tomas'], updated: 1 }, 201),
      ),
    });
    await toCreateTwo();

    fireEvent.click(screen.getByRole('button', { name: 'Create 2 guests' }));
    expect((await screen.findByRole('alert')).textContent).toBe(LOST);
    fireEvent.click(screen.getByRole('button', { name: 'Create 2 guests' }));
    await screen.findByRole('heading', { name: '2 guests created' });

    const [first, second] = keysSent(sent);
    expect(first).toMatch(/^\S+$/u);
    expect(second).not.toBe(first);
  });

  it('sends a new key after a row is refused and reopened', async () => {
    const sent = onImport({
      'POST /api/events/ev_1/guests/import': inTurn(
        () =>
          problem('validation_failed', 422, {
            violations: [
              { propertyPath: 'rows.3.email', message: 'Not an email.', code: 'validation_failed' },
            ],
          }),
        () => json({ created: ['g_ada'], updated: 1 }, 201),
      ),
    });
    await toCreateTwo();

    fireEvent.click(screen.getByRole('button', { name: 'Create 2 guests' }));
    await screen.findByRole('heading', { name: /rows? need a look/u });
    fireEvent.click(within(rowOf('Tomás Ruiz')).getByRole('button', { name: 'Drop this row' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    await screen.findByRole('heading', { name: 'Check it before anything is created' });
    fireEvent.click(screen.getByRole('button', { name: 'Create 1 guest' }));
    await screen.findByRole('heading', { name: '1 guest created' });

    const [first, second] = keysSent(sent);
    expect(second).not.toBe(first);
  });
});

describe('The Fix rows filters write their counts as the shown language does (sc-131164)', () => {
  const NARROW = ' ';

  function filters(): string[] {
    return Array.from(
      document.querySelectorAll('.gi-filter-count'),
      (one) => one.textContent ?? '',
    );
  }

  async function toFix(rows: number, bad: number): Promise<void> {
    onImport();
    await choose(
      'Guests.csv',
      [
        'Full name,Email',
        ...Array.from({ length: rows }, (_, at) =>
          at < bad ? `Guest ${at + 1},guest${at + 1}` : `Guest ${at + 1},guest${at + 1}@mail.com`,
        ),
      ].join('\n'),
    );
    fireEvent.click(await screen.findByRole('button', { name: /^Next · fix/u }));
    await screen.findByRole('heading', { name: '1,200 of 1,234 rows need a look' });
  }

  it.each([
    ['en', ['1,200', '1,200', '0']],
    ['fr', [`1${NARROW}200`, `1${NARROW}200`, '0']],
    ['es', ['1200', '1200', '0']],
    ['pt', ['1200', '1200', '0']],
  ])(
    'in %s, counts 1200 open rows as the title does',
    async (language, counts) => {
      await toFix(1234, 1200);
      await act(() => i18next.changeLanguage(language));
      try {
        await waitFor(() => expect(filters()).toEqual(counts));
      } finally {
        await act(() => i18next.changeLanguage('en'));
      }
    },
    60_000,
  );

  it.each([
    ['en', '10,000'],
    ['es', '10.000'],
    ['fr', `10${NARROW}000`],
    ['pt', '10\u00a0000'],
  ])(
    'in %s, groups a five-digit count of 10000 problems',
    async (language, all) => {
      onImport();
      await choose(
        'Guests.csv',
        [
          'Full name,Email,Mobile',
          ...Array.from(
            { length: 5000 },
            (_, at) => `Guest ${at + 1},guest${at + 1},07700 ${String(900001 + at)}`,
          ),
        ].join('\n'),
      );
      fireEvent.click(await screen.findByRole('button', { name: /^Next · fix/u }));
      await screen.findByRole('heading', { name: /need a look$/u });
      await act(() => i18next.changeLanguage(language));
      try {
        await waitFor(() => expect(filters()[0]).toBe(all));
      } finally {
        await act(() => i18next.changeLanguage('en'));
      }
    },
    120_000,
  );

  it.each([
    ['en', ['1,200', '1,199', '1']],
    ['fr', [`1${NARROW}200`, `1${NARROW}199`, '1']],
  ])(
    'in %s, moves one decided row from Still to decide to Decided',
    async (language, counts) => {
      await toFix(1234, 1200);
      fireEvent.click(within(rowOf('Guest 1')).getByRole('button', { name: 'Leave empty' }));
      await act(() => i18next.changeLanguage(language));
      try {
        await waitFor(() => expect(filters()).toEqual(counts));
      } finally {
        await act(() => i18next.changeLanguage('en'));
      }
    },
    60_000,
  );
});

const RUN = {
  id: 'run_1',
  importedAt: '2026-11-02T20:15:00+00:00',
  file: 'Tunde’s side.xlsx',
  read: 17,
  created: 12,
  updated: 3,
  fixed: 4,
  leftOut: 2,
  importedBy: 'Tunde Bakare',
  reversibleUntil: '2030-11-14T15:00:00+00:00',
  untilStart: true,
  left: 10,
  arrived: 2,
  reversal: null,
};

const OLD_RUN = {
  ...RUN,
  id: 'run_0',
  importedAt: '2025-09-28T19:20:00+00:00',
  file: 'First go.xlsx',
  updated: 0,
  importedBy: null,
  reversibleUntil: '2025-10-28T19:20:00+00:00',
  untilStart: false,
};

describe('Imports so far (sc-3783)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('is not shown with no runs, and the first step reads as before', async () => {
    onImport({ 'GET /api/events/ev_1/guests/imports': () => json({ runs: [] }) });
    await screen.findByRole('heading', { name: 'Import guests' });

    expect(screen.queryByRole('heading', { name: 'Imports so far' })).toBeNull();
  });

  it('lists each run with its counts, who ran it and why it can or can’t be reversed', async () => {
    onImport({ 'GET /api/events/ev_1/guests/imports': () => json({ runs: [RUN, OLD_RUN] }) });

    const section = (await screen.findByRole('heading', { name: 'Imports so far' })).closest(
      'section',
    ) as HTMLElement;
    const [recent, old] = within(section).getAllByRole('listitem');
    expect(within(recent as HTMLElement).getByRole('heading', { level: 3 }).textContent).toBe(
      'Nov 2, 21:15 · “Tunde’s side.xlsx”',
    );
    expect(recent?.textContent).toContain(
      '17 rows read · 12 created · 3 updated · 4 fixed · 2 left out',
    );
    expect(recent?.textContent).toContain('Run by Tunde Bakare');
    expect(recent?.textContent).toContain(
      'Can be reversed until Nov 14, 2030, 16:00, when the event starts',
    );
    expect(old?.textContent).toContain('17 rows read · 12 created · 4 fixed · 2 left out');
    expect(old?.textContent).toContain('Run by a former member');
    expect(old?.textContent).toContain('Can’t be reversed: it ran more than 30 days ago.');
    expect(within(old as HTMLElement).queryByRole('button')).toBeNull();
  });

  it('reverses a run after asking with focus on Keep, then Undo puts it back', async () => {
    const sent = onImport({
      'GET /api/events/ev_1/guests/imports': () => json({ runs: [RUN] }),
      'POST /api/events/ev_1/guests/imports/run_1/reversal': () =>
        json({
          removal: 'rm_1',
          removed: 10,
          kept: 2,
          run: {
            ...RUN,
            left: 0,
            reversal: {
              at: '2026-12-01T10:00:00+00:00',
              by: 'Folake Adeyemi',
              removal: 'rm_1',
              removed: 10,
              kept: 2,
            },
          },
        }),
      'DELETE /api/events/ev_1/guests/imports/run_1/reversal': () =>
        json({ restored: 10, run: RUN }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Reverse this import' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('Reverse the import of “Tunde’s side.xlsx”?');
    expect(dialog.textContent).toContain(
      'Removes exactly the 10 guests this run created, with any replies and seats they have since. Nothing else changes.',
    );
    expect(dialog.textContent).toContain('2 from this run have arrived and stay on the list.');
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Keep' }));

    fireEvent.click(within(dialog).getByRole('button', { name: 'Reverse it' }));

    const status = await screen.findByText(/Import reversed: 10 guests removed\./u);
    expect(status.textContent).toContain('2 kept because they’ve arrived.');
    expect(
      screen.getByText(/Reversed Dec 1, 11:00 by Folake Adeyemi: 10 guests removed\./u),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reverse this import' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    const undone = await screen.findByText(
      'Reverse undone. 10 guests are back, with their replies and seats.',
    );
    expect(undone.closest('.toast')).not.toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Reverse this import' }),
      ),
    );
    expect(sent.map((one) => one.line)).toContain(
      'DELETE /api/events/ev_1/guests/imports/run_1/reversal',
    );
    expect(sent.map((one) => one.line)).not.toContain(
      'POST /api/events/ev_1/guests/removals/rm_1/erasure',
    );
  });

  it('says so above the list when someone else reversed it first', async () => {
    let reads = 0;
    onImport({
      'GET /api/events/ev_1/guests/imports': () => {
        reads += 1;

        return json({
          runs: [
            reads === 1
              ? RUN
              : {
                  ...RUN,
                  reversal: {
                    at: '2026-12-01T10:00:00+00:00',
                    by: 'Tunde Bakare',
                    removal: 'rm_1',
                    removed: 10,
                    kept: 0,
                  },
                },
          ],
        });
      },
      'POST /api/events/ev_1/guests/imports/run_1/reversal': () => problem('import_reversed', 409),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Reverse this import' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Reverse it' }),
    );

    const title = await screen.findByRole('heading', { name: 'This import was reversed already' });
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(await screen.findByText(/Reversed Dec 1, 11:00 by Tunde Bakare/u)).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

describe('Fix rows applies one fix to every row like it (sc-147758)', { timeout: 30_000 }, () => {
  const GROUPS = [
    ...Array<string>(12).fill('Family'),
    ...Array<string>(10).fill('Friends'),
    ...Array<string>(8).fill('Work'),
  ];
  const GIVEN = [
    'Name,Mobile,Group,Dietary',
    ...GROUPS.map((group, at) =>
      [
        `Guest ${at + 1}`,
        at === 0 ? '+44 7400 200001' : `07400 2000${String(at + 1).padStart(2, '0')}`,
        group,
        at >= 25 ? 'no nuts!!' : '',
      ].join(','),
    ),
  ].join('\n');

  const NO_GROUPS: Record<string, Answer> = {
    'GET /api/events/ev_1/guests': () => json({ ...LIST, groups: [] }),
  };

  async function toFix(): Promise<void> {
    await choose('Guest list.csv', GIVEN);
    fireEvent.click(await screen.findByRole('button', { name: /^Next · fix/u }));
    await screen.findByRole('heading', { name: /rows need a look/u });
  }

  function problemOf(id: string): HTMLElement {
    const found = document.querySelector<HTMLElement>(`[data-problem="${id}"]`);
    if (found == null) throw new Error(`no ${id}`);

    return found;
  }

  function named(id: string, name: string | RegExp): HTMLButtonElement | null {
    const buttons = problemOf(id).querySelectorAll<HTMLButtonElement>('button');

    return (
      Array.from(buttons).find((one) => {
        const label = one.getAttribute('aria-label') ?? one.textContent ?? '';
        return typeof name === 'string' ? label === name : name.test(label);
      }) ?? null
    );
  }

  function button(id: string, name: string | RegExp): HTMLButtonElement {
    const found = named(id, name);
    if (found == null) throw new Error(`no ${String(name)} on ${id}`);

    return found;
  }

  const status = () => document.querySelector('[role="status"]')?.textContent;
  const openFilter = () =>
    Array.from(document.querySelectorAll<HTMLButtonElement>('.gi-filter')).find((one) =>
      one.textContent?.startsWith('Still to decide'),
    ) ?? document.body;
  const stillToDecide = () => openFilter().textContent?.replace(/\D/gu, '');

  it('applies Add +44 to the other 28 rows, and Undo all returns them, focus kept on the button', async () => {
    onImport(NO_GROUPS);
    await toFix();
    expect(stillToDecide()).toBe('64');

    fireEvent.click(button('3:noCode', 'Add +44'));
    const apply = button('3:noCode', 'Apply to 28 similar rows: Add +44');
    apply.focus();
    fireEvent.click(apply);

    const undoAll = button('3:noCode', 'Undo all 28: Add +44');
    expect(undoAll).toBe(apply);
    expect(document.activeElement).toBe(undoAll);
    expect(status()).toBe('Add +44: applied to 28 more rows. 35 still to decide.');
    expect(stillToDecide()).toBe('35');
    expect(button('31:noCode', 'Undo')).toBeTruthy();
    expect(named('31:noCode', /^Apply|^Undo all/u)).toBeNull();

    fireEvent.click(button('4:noCode', 'Undo'));
    expect(button('3:noCode', 'Undo all 27: Add +44')).toBe(apply);

    fireEvent.click(apply);
    expect(document.activeElement).toBe(apply);
    expect(apply.getAttribute('aria-label')).toBe('Apply to 28 similar rows: Add +44');
    expect(status()).toBe('Undone on 27 rows. 63 still to decide.');
    expect(within(problemOf('3:noCode')).getByText('Phone: +44 7400 200002')).toBeTruthy();
  });

  it('decides the Given in ten presses and creates 30 guests in three new groups', async () => {
    const sent = onImport({
      ...NO_GROUPS,
      'POST /api/events/ev_1/guests/import': () =>
        json({ created: Array.from({ length: 30 }, (_, at) => `g_${at}`), updated: 0 }, 201),
    });
    await toFix();
    const twice = (id: string, fix: string) => {
      fireEvent.click(button(id, fix));
      fireEvent.click(button(id, /^Apply to/u));
    };
    twice('3:noCode', 'Add +44');
    twice('2:group', 'Create a group “Family”');
    twice('14:group', 'Create a group “Friends”');
    twice('24:group', 'Create a group “Work”');
    twice('27:dietary', 'Preference');
    expect(stillToDecide()).toBe('0');

    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create 30 guests' }));
    await screen.findByRole('heading', { name: '30 guests created' });
    const posted = sent.find((one) => one.line === 'POST /api/events/ev_1/guests/import');
    const rows = (posted?.body as { rows: { mobile: { countryCode: string }; group: unknown }[] })
      .rows;
    expect(rows).toHaveLength(30);
    expect(rows.every((row) => row.mobile.countryCode === 'GB')).toBe(true);
    expect(rows.filter((row) => JSON.stringify(row.group) === '{"name":"Family"}')).toHaveLength(
      12,
    );
  });

  it('keeps the row just decided under Still to decide until a filter is pressed', async () => {
    onImport(NO_GROUPS);
    await toFix();
    fireEvent.click(openFilter());

    fireEvent.click(button('3:noCode', 'Add +44'));
    expect(stillToDecide()).toBe('63');
    expect(button('3:noCode', 'Apply to 28 similar rows: Add +44')).toBeTruthy();

    fireEvent.click(button('4:noCode', 'Add +44'));
    expect(document.querySelector('[data-problem="3:noCode"]')).toBeNull();
    expect(problemOf('4:noCode')).toBeTruthy();

    fireEvent.click(openFilter());
    expect(document.querySelector('[data-problem="4:noCode"]')).toBeNull();
  });

  it('offers nothing after Drop this row, nor with no other row like it', async () => {
    onImport(NO_GROUPS);
    await toFix();
    fireEvent.click(button('3:noCode', 'Drop this row'));
    expect(named('3:noCode', /^Apply to/u)).toBeNull();

    fireEvent.click(button('14:group', 'Create a group “Friends”'));
    fireEvent.click(button('14:group', /^Apply to/u));
    fireEvent.click(button('14:group', /^Undo all/u));
    fireEvent.click(button('15:group', 'Create a group “Friends”'));
    expect(button('15:group', 'Apply to 8 similar rows: Create a group “Friends”')).toBeTruthy();
  });
});

describe('Import guests from a pasted list (sc-171854)', () => {
  async function pasteBox() {
    fireEvent.click(await screen.findByRole('button', { name: 'Or paste a list' }));
    return screen.getByRole('textbox', { name: 'Paste the list' });
  }

  function read() {
    fireEvent.click(screen.getByRole('button', { name: 'Read the list' }));
  }

  it('flags a Dutch mobile of a length the Netherlands uses that is too short to be one (sc-183962)', async () => {
    onImport();
    fireEvent.change(await pasteBox(), {
      target: { value: 'Sanne de Vries +31 6 1234\nDr & Mrs Bello +44 7911 123456' },
    });
    read();

    await screen.findByRole('heading', { name: '1 of 2 rows need a look' });
    const sanne = rowOf('Sanne de Vries');
    expect(within(sanne).getByText('Phone number too short or too long')).toBeTruthy();
    expect(within(sanne).getByText('This number is too short for the Netherlands.')).toBeTruthy();
    expect(within(sanne).getByRole('button', { name: 'Leave empty' })).toBeTruthy();
    expect(within(sanne).getByText('Drop this row').closest('button')).toBeTruthy();
  });

  it.each(['+44 7700 900123', '+1 123 456 7890'])('translates %s paste warnings', async (phone) => {
    onImport({
      'GET /api/events/ev_1': () => json({ event: { ...EVENT, organisationCountry: 'US' } }),
    });
    fireEvent.change(await pasteBox(), {
      target: {
        value: [`Ada ${phone}`, 'Bisi 123 456 7890 / 012 345 6789', 'Cara +44 7911 123456'].join(
          '\n',
        ),
      },
    });
    read();
    await screen.findByText('This phone number cannot be used.');
    expect(within(rowOf('Ada')).getByText('Phone', { selector: '.gi-kind' })).toBeTruthy();

    try {
      for (const [locale, singular, plural, leave, drop] of [
        [
          'en',
          'This phone number cannot be used.',
          'None of these phone numbers can be used.',
          'Leave empty',
          'Drop this row',
        ],
        [
          'es',
          'Este número de teléfono no se puede usar.',
          'No se puede usar ninguno de estos números de teléfono.',
          'Dejar vacío',
          'Descartar esta fila',
        ],
        [
          'fr',
          'Ce numéro de téléphone ne peut pas être utilisé.',
          'Aucun de ces numéros de téléphone ne peut être utilisé.',
          'Laisser vide',
          'Écarter cette ligne',
        ],
        [
          'pt',
          'Não é possível usar este número de telefone.',
          'Não é possível usar nenhum destes números de telefone.',
          'Deixar em branco',
          'Excluir esta linha',
        ],
      ] as const) {
        await act(() => i18next.changeLanguage(locale));
        expect(screen.getByText(singular)).toBeTruthy();
        expect(screen.getByText(plural)).toBeTruthy();
        for (const guest of ['Ada', 'Bisi']) {
          expect(
            within(rowOf(guest))
              .getAllByRole('button')
              .map((button) => button.textContent),
          ).toEqual([leave, drop]);
        }
      }
    } finally {
      await act(() => i18next.changeLanguage('en'));
    }

    for (const action of [/Leave empty/u, /Drop this row/u]) {
      fireEvent.click(within(rowOf('Bisi')).getByRole('button', { name: action }));
      fireEvent.click(within(rowOf('Bisi')).getByRole('button', { name: 'Undo' }));
      expect(
        within(rowOf('Bisi')).getByText('None of these phone numbers can be used.'),
      ).toBeTruthy();
    }
  });

  it.each(['+44 7700 900123', '+1 123 456 7890'])('holds %s in file import', async (phone) => {
    const sent = onImport({
      'POST /api/events/ev_1/guests/import': () =>
        json({ created: ['g_ada', 'g_bisi'], updated: 0 }, 201),
    });
    await choose('Guests.csv', `Full name,Phone\nAda,${phone}\nBisi,+44 7911 123456`);
    fireEvent.click(await screen.findByRole('button', { name: 'Next · fix 1 row' }));
    await screen.findByText('This phone number cannot be used.');
    const ada = within(rowOf('Ada'));
    expect(ada.getByText('Phone', { selector: '.gi-kind' })).toBeTruthy();
    expect(ada.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Leave empty',
      'Drop this row',
    ]);
    fireEvent.click(ada.getByRole('button', { name: 'Leave empty' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create 2 guests' }));
    await screen.findByRole('heading', { name: '2 guests created' });

    expect(
      sent.find(({ line }) => line === 'POST /api/events/ev_1/guests/import')?.body,
    ).toMatchObject({
      rows: [
        { fullName: 'Ada', mobile: null },
        { fullName: 'Bisi', mobile: { number: '+447911123456' } },
      ],
    });
  });

  it('uses short country names with their English and Spanish articles in pasted length warnings', async () => {
    onImport({
      'GET /api/events/ev_1': () => json({ event: { ...EVENT, organisationCountry: 'GB' } }),
    });
    fireEvent.change(await pasteBox(), {
      target: {
        value: [
          'Ada +44 7700 90',
          'Bisi +44 7700 900123 4567',
          'Chidi +1 202 555',
          'Ife +120255501234567',
          'Dami +234 803 11',
          'Emeka +33 6 12',
          'Folake +298 123',
          'Gabi +31 6 12',
          'Hana +63 917 12',
          'Ini +970 12',
          'Jide +599 71712',
          'Kemi +246 12',
          'Lola +852 1234',
          'Moyo +853 12345',
          'Ngozi +247 1234',
          'Ola +44 1624 1234',
          'Peju +672 3 12',
        ].join('\n'),
      },
    });
    read();

    expect(await screen.findByText('This number is too short for the UK.')).toBeTruthy();
    expect(screen.getByText('This number is too long for the UK.')).toBeTruthy();
    expect(screen.getByText('This number is too short for the US.')).toBeTruthy();
    expect(screen.getByText('This number is too long for the US.')).toBeTruthy();
    expect(screen.getByText('This number is too short for the Netherlands.')).toBeTruthy();
    expect(screen.getByText('This number is too short for Nigeria.')).toBeTruthy();
    expect(screen.getByText('This number is too short for France.')).toBeTruthy();
    expect(screen.getByText('This number is too short for the Faroe Islands.')).toBeTruthy();

    await act(() => i18next.changeLanguage('es'));
    try {
      expect(screen.getByText('Este número es demasiado corto para el RU.')).toBeTruthy();
      expect(screen.getByText('Este número es demasiado largo para el RU.')).toBeTruthy();
      expect(screen.getByText('Este número es demasiado corto para los EE. UU.')).toBeTruthy();
      expect(
        screen.getByText('Este número es demasiado corto para los Países Bajos.'),
      ).toBeTruthy();
      expect(screen.getByText('Este número es demasiado corto para las Filipinas.')).toBeTruthy();
      expect(screen.getByText('Este número es demasiado corto para Palestina.')).toBeTruthy();
      expect(screen.getByText('Este número es demasiado corto para Hong Kong.')).toBeTruthy();
      expect(screen.getByText('Este número es demasiado corto para Macao.')).toBeTruthy();
      expect(
        screen.getByText('Este número es demasiado corto para la Isla de la Ascensión.'),
      ).toBeTruthy();
      expect(screen.getByText('Este número es demasiado corto para la Isla de Man.')).toBeTruthy();
      expect(screen.getByText('Este número es demasiado corto para la Isla Norfolk.')).toBeTruthy();
      expect(
        screen.getByText('Este número es demasiado corto para el Caribe neerlandés.'),
      ).toBeTruthy();
      expect(
        screen.getByText(
          'Este número es demasiado corto para el Territorio Británico del Océano Índico.',
        ),
      ).toBeTruthy();
      expect(screen.getByText('Este número es demasiado corto para Nigeria.')).toBeTruthy();
      expect(screen.getByText('Este número es demasiado corto para Francia.')).toBeTruthy();
    } finally {
      await act(() => i18next.changeLanguage('en'));
    }
  });

  it('uses the English article in both pasted warnings for missing country codes', async () => {
    onImport({
      'GET /api/events/ev_1': () => json({ event: { ...EVENT, organisationCountry: 'GB' } }),
    });
    fireEvent.change(await pasteBox(), {
      target: { value: 'Ada 07400 123123\nBisi 077009000000000' },
    });
    read();

    expect(
      await screen.findByText(/The event’s organisation is in the UK, where numbers start \+44\./u),
    ).toBeTruthy();
    expect(screen.getByText(/is invalid for the UK \(\+44\)\./u)).toBeTruthy();

    await act(() => i18next.changeLanguage('es'));
    try {
      expect(screen.getByText(/es \+44 \(RU\)\./u)).toBeTruthy();
      expect(screen.getByText(/sigue sin ser válido con el prefijo \+44 \(RU\)\./u)).toBeTruthy();
    } finally {
      await act(() => i18next.changeLanguage('en'));
    }
  });

  it('uses the US short name in both pasted warnings for missing country codes', async () => {
    onImport({
      'GET /api/events/ev_1': () => json({ event: { ...EVENT, organisationCountry: 'US' } }),
    });
    fireEvent.change(await pasteBox(), {
      target: { value: 'Ada 202 555 0123\nBisi 20255501454567' },
    });
    read();

    expect(
      await screen.findByText(/The event’s organisation is in the US, where numbers start \+1\./u),
    ).toBeTruthy();
    expect(screen.getByText(/is invalid for the US \(\+1\)\./u)).toBeTruthy();
  });

  it('spells out États-Unis in both French pasted warnings for missing country codes', async () => {
    onImport({
      'GET /api/events/ev_1': () => json({ event: { ...EVENT, organisationCountry: 'US' } }),
    });
    fireEvent.change(await pasteBox(), {
      target: { value: 'Ada Test 202 555 0123\nCamille Test 202 555 012' },
    });
    read();
    await screen.findByText(/The event’s organisation is in the US, where numbers start \+1\./u);

    await act(() => i18next.changeLanguage('fr'));
    try {
      const ada = within(rowOf('Ada Test'));
      expect(
        ada.getByText(
          'Il manque l’indicatif du pays. Pays de l’organisation de l’événement : États-Unis (indicatif +1).',
        ),
      ).toBeTruthy();
      expect(ada.getByRole('button', { name: 'Ajouter +1' })).toBeTruthy();
      const camille = within(rowOf('Camille Test'));
      expect(
        camille.getByText(
          'Il manque l’indicatif du pays. Ce numéro reste invalide avec l’indicatif +1 (États-Unis).',
        ),
      ).toBeTruthy();
      expect(camille.queryByRole('button', { name: 'Ajouter +1' })).toBeNull();
    } finally {
      await act(() => i18next.changeLanguage('en'));
    }
  });

  it('reviews every row, remembers decisions on Back and sends only guest rows', async () => {
    const sent = onImport({
      'POST /api/events/ev_1/guests/import': () =>
        json({ created: ['g_new', 'g_other'], updated: 0 }, 201),
    });
    const box = await pasteBox();
    expect(document.activeElement).toBe(box);
    read();
    expect(screen.getByRole('alert').textContent).toContain('Nothing to read.');
    expect(box.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(box);

    const input =
      'Good morning 🙏🏾\nChief Mrs Adaeze Okonkwo 0803 123 4567\nUncle Segun\n08099887766 +2';
    fireEvent.change(box, { target: { value: input } });
    expect(screen.queryByRole('alert')).toBeNull();
    read();

    await screen.findByRole('heading', { name: '2 of 3 rows need a look' });
    expect(screen.queryByText('Columns')).toBeNull();
    expect(within(rowOf('Uncle Segun')).getByText(/08099887766 \+2/u)).toBeTruthy();
    fireEvent.click(
      within(rowOf('Good morning 🙏🏾')).getByRole('button', { name: /Drop this row/u }),
    );
    const adaeze = within(rowOf('Chief Mrs Adaeze Okonkwo'));
    expect(adaeze.getByText('Phone without a country code', { selector: '.gi-kind' })).toBeTruthy();
    expect(
      adaeze.getByText(
        'This number has no country code. The event’s organisation is in Nigeria, where numbers start +234.',
      ),
    ).toBeTruthy();
    fireEvent.click(adaeze.getByRole('button', { name: 'Add +234' }));
    fireEvent.click(adaeze.getByRole('button', { name: /Apply to 1 similar row/u }));
    await screen.findByRole('heading', { name: 'All 3 rows decided' });

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    const reopened = screen.getByRole('textbox', { name: 'Paste the list' });
    expect(reopened).toHaveProperty('value', input);
    read();
    await screen.findByRole('heading', { name: 'All 3 rows decided' });
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create 2 guests' }));
    await screen.findByRole('heading', { name: '2 guests created' });

    const posted = sent.find((request) => request.line === 'POST /api/events/ev_1/guests/import');
    expect(posted?.body).toMatchObject({
      source: 'pasted',
      read: 3,
      dropped: 1,
      rows: [
        {
          row: 2,
          fullName: 'Chief Mrs Adaeze Okonkwo',
          mobile: { countryCode: 'NG', number: '+2348031234567' },
        },
        {
          row: 3,
          fullName: 'Uncle Segun',
          mobile: { countryCode: 'NG', number: '+2348099887766' },
          companions: 2,
        },
      ],
    });
    expect(posted?.body).not.toHaveProperty('file');
    expect(JSON.stringify(sent)).not.toContain('Good morning');
    expect(window.localStorage.getItem('soirely:importKept:ev_1')).toBeNull();
  });

  it('reopens kept pasted rows and starts a fresh import only after discarding them', async () => {
    onImport({
      'POST /api/events/ev_1/guests/import': () => json({ created: ['g_tunde'], updated: 0 }, 201),
    });
    const box = await pasteBox();
    fireEvent.change(box, { target: { value: 'Tunde Ade\nUncle Segun 08099887766' } });
    read();
    await screen.findByRole('heading', { name: '1 of 2 rows need a look' });
    fireEvent.click(screen.getByRole('button', { name: 'Next · check and create' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Create the 1 decided row now, keep 1 for later' }),
    );
    await screen.findByRole('heading', { name: '1 guest created' });
    cleanup();
    vi.restoreAllMocks();

    onImport();
    await screen.findByRole('heading', { name: '1 of 1 rows need a look' });
    expect(screen.getByText(/^Kept from your pasted list on /u)).toBeTruthy();
    expect(rowOf('Uncle Segun')).toBeTruthy();
    expect(screen.queryByText('Tunde Ade')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Start a new import' }));
    const ask = await screen.findByRole('alertdialog');
    fireEvent.click(within(ask).getByRole('button', { name: 'Discard them and start again' }));

    const fresh = await pasteBox();
    expect(fresh).toHaveProperty('value', '');
    expect(window.localStorage.getItem('soirely:importKept:ev_1')).toBeNull();
    fireEvent.change(fresh, { target: { value: 'Ada Obi' } });
    read();
    await screen.findByRole('heading', { name: 'All 1 row decided' });
    expect(screen.queryByText(/^Kept from your pasted list on /u)).toBeNull();
  });

  it('refuses more than 5,000 rows and keeps the pasted text ready to split', async () => {
    onImport();
    const box = await pasteBox();
    const input = Array.from({ length: 5_001 }, (_, at) => `Guest ${at + 1}`).join('\n');
    fireEvent.change(box, { target: { value: input } });
    read();

    expect(screen.getByRole('alert').textContent).toContain('Your list has 5,001 rows');
    expect(box).toHaveProperty('value', input);
    expect(document.activeElement).toBe(box);
    fireEvent.click(screen.getByRole('button', { name: 'Use a file instead' }));
    expect(screen.queryByRole('textbox', { name: 'Paste the list' })).toBeNull();
    expect(screen.getByRole('button', { name: /Drop the file here/u })).toBeTruthy();
  });

  it('asks about the chosen number and reopens Keep one when its earlier row is dropped', async () => {
    onImport();
    const box = await pasteBox();
    fireEvent.change(box, {
      target: { value: 'Ada +234 803 111 2222\nBisi 0803 111 2222 / 0705 333 4444' },
    });
    read();

    await screen.findByRole('heading', { name: '1 of 2 rows need a look' });
    expect(screen.queryByText('Twice in the list')).toBeNull();
    fireEvent.click(within(rowOf('Bisi')).getByRole('button', { name: 'Use +234 803 111 2222' }));
    fireEvent.click(within(rowOf('Bisi')).getByRole('button', { name: 'Keep one' }));
    expect(within(rowOf('Bisi')).getByText(/Kept as one guest/u)).toBeTruthy();

    fireEvent.click(within(rowOf('Ada')).getByRole('button', { name: /Drop this row/u }));
    expect(screen.queryByText('Twice in the list')).toBeNull();
    fireEvent.click(within(rowOf('Ada')).getByRole('button', { name: 'Undo' }));
    expect(within(rowOf('Bisi')).getByText(/Kept as one guest/u)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Paste the list' }), {
      target: { value: 'Bisi 0803 111 2222 / 0705 333 4444' },
    });
    read();
    expect(await screen.findByRole('button', { name: 'Use +234 705 333 4444' })).toBeTruthy();
  });
});
