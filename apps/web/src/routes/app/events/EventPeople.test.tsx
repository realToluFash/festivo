import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setSessionState, type Session } from '../../../session.ts';
import { __forgetTab } from '../../../tabKept.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { readAddressesInline } from '../../../components/wholeAddressTesting.ts';
import { routes } from '../../index.tsx';

const IRE = membership({ id: 'org_1', name: 'Ìrè Events' });
const MEMBER = membership({
  ...IRE,
  role: { id: 'role_3', seededAs: 'member', name: null },
  permissions: [],
});

const EVENT = {
  id: 'ev_1',
  organisationId: 'org_1',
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

interface Row {
  id: string;
  membershipId: string | null;
  user: { id: string; name: string } | null;
  role: string;
  jobLabel: string | null;
  outside: boolean;
  address: string | null;
  addressKind: 'email' | 'mobile' | null;
  endsAt: string | null;
  doorCode?: string | null;
}

function person(id: string, name: string, role: string, jobLabel: string | null = null): Row {
  return {
    id: `p_${id}`,
    membershipId: `m_${id}`,
    user: { id: `u_${id}`, name },
    role,
    jobLabel,
    outside: false,
    address: null,
    addressKind: null,
    endsAt: null,
  };
}

/** Someone from outside the organisation (sc-71): with an account, or only an address until they join. */
function outsider(
  id: string,
  held: { name: string } | { address: string | null },
  role: string,
): Row {
  const address = 'address' in held ? held.address : null;

  return {
    id: `p_${id}`,
    membershipId: null,
    user: 'name' in held ? { id: `u_${id}`, name: held.name } : null,
    role,
    jobLabel: null,
    outside: true,
    address,
    addressKind: address == null ? null : address.includes('@') ? 'email' : 'mobile',
    endsAt: EVENT.endsAt,
  };
}

const TOM = person('tom', 'Tom Becker', 'can_check_in', 'Bar and drinks');
const PRIYA = person('priya', 'Priya Shah', 'lead');
const ANA = person('ana', 'Ana Souza', 'can_edit');

/** What the API reads out on the event for each role, as `EventRole::permissions` gives it, cut to what this page asks. */
const ON_THE_EVENT: Record<string, string[]> = {
  lead: ['events.read', 'events.manage', 'people.read', 'people.manage'],
  can_edit: ['events.read', 'events.manage', 'people.read'],
  can_view: ['events.read', 'people.read'],
  can_check_in: ['events.read', 'people.read'],
};

let reader = IRE;

const MEMBERS = [
  { membershipId: 'm_folake', name: 'Folake Adeyemi', userId: 'u_folake' },
  { membershipId: 'm_julien', name: 'Julien Moreau', userId: 'u_julien' },
  { membershipId: 'm_tom', name: 'Tom Becker', userId: 'u_tom' },
  { membershipId: 'm_kofi', name: 'Kofi Mensah', userId: 'u_kofi' },
  { membershipId: 'm_sade', name: 'Sade Bello', userId: 'u_sade' },
  { membershipId: 'm_priya', name: 'Priya Shah', userId: 'u_priya' },
];

function signedIn(organisation = IRE, userId = 'u_folake'): void {
  reader = organisation;
  const session: Session = {
    name: 'Folake Adeyemi',
    email: 'folake@ire.events',
    verified: true,
    complete: true,
    awaiting: null,
    providers: [],
    userId,
    needsOrganisation: false,
    hasPassword: true,
    organisation,
    organisations: [organisation],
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

type Answer = (body: unknown) => Response | Promise<Response>;

async function onPeople(
  people: Row[],
  answers: Record<string, Answer> = {},
  userId = 'u_folake',
): Promise<{ line: string; body: unknown }[]> {
  const sent: { line: string; body: unknown }[] = [];
  const role = people.find((one) => one.user?.id === userId)?.role;
  const holding =
    reader.role.seededAs === 'member' ? (ON_THE_EVENT[role ?? ''] ?? []) : reader.permissions;

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    sent.push({ line, body });

    const answer = answers[line];
    if (answer != null) return answer(body);
    if (line === 'GET /api/events/ev_1') return json({ event: { ...EVENT, permissions: holding } });
    if (line === 'GET /api/events/ev_1/people')
      return json({ people, owners: ['Folake Adeyemi'], admins: ['Julien Moreau'] });
    if (line === 'GET /api/events/ev_1/door-codes') return json({ doorCodes: [], shifts: [] });
    if (line === 'GET /api/events/ev_1/people/addable')
      return json({
        members: MEMBERS.filter(
          (one) =>
            one.userId !== userId && !people.some((on) => on.membershipId === one.membershipId),
        ).map(({ membershipId, name }) => ({ membershipId, name })),
      });

    return json({});
  });
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1/people'] })}
    />,
  );
  await peopleShown();

  return sent;
}

async function peopleShown(): Promise<void> {
  await screen.findByRole('heading', { level: 1, name: 'People' });
  await waitFor(() => expect(people().querySelector('.people-foot')).not.toBeNull());
}

function people(): HTMLElement {
  const page = document.querySelector<HTMLElement>('.event-people');
  if (page == null) throw new Error('People is not on the page');

  return page;
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-28T12:00:00Z'));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  __forgetTab();
});

describe('People on an event, at a desk (sc-29915)', () => {
  it('draws its buttons and lists as the demo does, with none of the browser’s own look', () => {
    const parts = readFileSync(
      join(import.meta.dirname, '../../../components/SettingsParts.css'),
      'utf8',
    );
    const rule = (selector: string) => parts.split(`\n${selector} {`)[1]?.split('}')[0] ?? '';

    expect(rule(':where(.desk) button')).toMatch(
      /border: 0;[\s\S]*background: none;[\s\S]*text-align: start;/u,
    );
    expect(rule(':where(.desk) :is(h1, h2, h3, p, ul, ol)')).toMatch(
      /margin: 0;[\s\S]*padding: 0;/u,
    );
    expect(rule(':where(.desk) :is(ul, ol)')).toMatch(/list-style: none;/u);
  });

  it('lists everyone by role, then by name, each with their role and job label', async () => {
    signedIn();
    await onPeople([TOM, ANA, PRIYA]);

    const rows = within(people())
      .getAllByRole('listitem')
      .map((row) => row.textContent);

    expect(rows).toEqual([
      expect.stringContaining('Priya ShahLead'),
      expect.stringContaining('Ana SouzaCan edit'),
      expect.stringContaining('Tom BeckerCan check guests in · Bar and drinks'),
    ]);
    expect(
      screen.getByRole('heading', { level: 1, name: 'People' }).closest('.desk'),
    ).not.toBeNull();
    expect(within(people()).getByText('3')).toBeDefined();
    expect(
      await within(people()).findByText(
        'Folake Adeyemi and Julien Moreau see every event, as owner and admin of Ìrè Events.',
      ),
    ).toBeDefined();
    expect(
      screen
        .getAllByRole('link', { name: 'People' })
        .some((link) => link.getAttribute('aria-current') === 'page'),
    ).toBe(true);
  });

  it('shows a new event as nobody on it, with Add for an owner', async () => {
    signedIn();
    await onPeople([]);

    expect(within(people()).getByText('Nobody is on this event yet.')).toBeDefined();
    expect(
      await within(people()).findByRole('button', { name: 'Add by name, email or mobile' }),
    ).toBeDefined();
  });

  it('gives somebody who only reads it no Add, nothing that opens, and who changes it', async () => {
    signedIn(MEMBER, 'u_ana');
    const sent = await onPeople([PRIYA, ANA], {}, 'u_ana');

    expect(within(people()).queryByRole('button')).toBeNull();
    expect(within(people()).getByText('Can edit · You')).toBeDefined();
    expect(
      within(people()).getByText('Only owners, admins and the lead change who’s on this event.'),
    ).toBeDefined();
    expect(
      within(people()).getByText(
        'Folake Adeyemi and Julien Moreau see every event, as owner and admin of Ìrè Events.',
      ),
    ).toBeDefined();
    expect(sent.some((one) => one.line === 'GET /api/events/ev_1/people/addable')).toBe(false);
    expect(sent.some((one) => /^GET \/api\/orgs\/[^/]+\/members/u.test(one.line))).toBe(false);
  });

  it('lets the event’s lead open everyone but themselves, and add members without Members', async () => {
    signedIn(MEMBER, 'u_priya');
    const sent = await onPeople([PRIYA, ANA], {}, 'u_priya');

    expect(within(people()).getByText('Lead · You')).toBeDefined();
    expect(within(people()).getByRole('button', { name: /Ana Souza/ })).toBeDefined();
    expect(within(people()).queryByRole('button', { name: /Priya Shah/ })).toBeNull();

    fireEvent.click(
      await within(people()).findByRole('button', { name: 'Add by name, email or mobile' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Add people' });

    expect(within(dialog).getByRole('checkbox', { name: 'Folake Adeyemi' })).toBeDefined();
    expect(within(dialog).queryByRole('checkbox', { name: /Priya Shah/ })).toBeNull();
    expect(sent.some((one) => /^GET \/api\/orgs\/[^/]+\/members/u.test(one.line))).toBe(false);
  });

  it('saves a role as it is picked, keeps the dialog open, and Done returns focus', async () => {
    signedIn();
    const sent = await onPeople([PRIYA, TOM], {
      'PATCH /api/events/ev_1/people/p_tom': () => json({ person: { ...TOM, role: 'can_view' } }),
    });
    const row = within(people()).getByRole('button', { name: /Tom Becker/ });

    fireEvent.click(row);
    const dialog = screen.getByRole('dialog', { name: 'Role on this event' });
    const group = within(dialog).getByRole('group', { name: 'Tom Becker’s role on this event' });

    expect(document.activeElement).toBe(
      within(group).getByRole('radio', { name: /Can check guests in/ }),
    );

    fireEvent.click(within(group).getByRole('radio', { name: /Can view/ }));

    expect(await within(dialog).findByText('Saved. Tom Becker can view now.')).toBeDefined();
    expect(sent.find((one) => one.line === 'PATCH /api/events/ev_1/people/p_tom')?.body).toEqual({
      role: 'can_view',
    });
    expect(screen.getByRole('dialog', { name: 'Role on this event' })).toBeDefined();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(people()).getByRole('button', { name: /Tom Becker/ }),
      ),
    );
    expect(within(people()).getByRole('button', { name: /Tom Becker/ }).className).toContain(
      'is-on',
    );
    expect(within(people()).getByText('Can view · Bar and drinks')).toBeDefined();
  });

  it('puts the radio back and says so when a change fails', async () => {
    signedIn();
    await onPeople([TOM], {
      'PATCH /api/events/ev_1/people/p_tom': () => {
        throw new TypeError('offline');
      },
    });

    fireEvent.click(within(people()).getByRole('button', { name: /Tom Becker/ }));
    const dialog = screen.getByRole('dialog', { name: 'Role on this event' });
    fireEvent.click(within(dialog).getByRole('radio', { name: /Can edit/ }));

    expect(
      await within(dialog).findByText(
        'We couldn’t change Tom Becker’s role, so it’s still Can check guests in. Check your connection and pick again.',
      ),
    ).toBeDefined();
    expect(
      (within(dialog).getByRole('radio', { name: /Can check guests in/ }) as HTMLInputElement)
        .checked,
    ).toBe(true);
  });

  it('asks before removing, shows it removing, then says the person is off this event', async () => {
    signedIn();
    let answer: (done: Response) => void = () => {};
    const sent = await onPeople([PRIYA, TOM], {
      'DELETE /api/events/ev_1/people/p_tom': () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    });

    fireEvent.click(within(people()).getByRole('button', { name: /Tom Becker/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove from this event…' }));
    const ask = screen.getByRole('alertdialog', { name: 'Remove Tom Becker from this event?' });

    expect(
      within(ask).getByText('They lose this event on their next request. They stay in Ìrè Events.'),
    ).toBeDefined();
    const keep = within(ask).getByRole('button', { name: 'Keep Tom' });

    expect(document.activeElement).toBe(keep);
    expect(keep.getAttribute('title')).toBeNull();

    fireEvent.click(within(ask).getByRole('button', { name: 'Remove' }));
    const removing = await within(ask).findByRole('button', { name: 'Removing…' });

    expect(removing.getAttribute('aria-busy')).toBe('true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('alertdialog', { name: /Remove Tom Becker/ })).toBe(ask);

    answer(new Response(null, { status: 204 }));

    expect(await screen.findByText('Tom Becker is off this event.')).toBeDefined();
    expect(sent.some((one) => one.line === 'DELETE /api/events/ev_1/people/p_tom')).toBe(true);
    expect(within(people()).queryByText('Tom Becker')).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(people()).getByRole('button', { name: 'Add by name, email or mobile' }),
      ),
    );
  });

  it('keeps the radios enabled and focused while saving, and sends an arrowed role once the arrows rest', async () => {
    signedIn();
    const sent = await onPeople([PRIYA, TOM], {
      'PATCH /api/events/ev_1/people/p_tom': (body) =>
        json({ person: { ...TOM, role: (body as { role: string }).role } }),
    });
    const patches = () => sent.filter((one) => one.line === 'PATCH /api/events/ev_1/people/p_tom');

    fireEvent.click(within(people()).getByRole('button', { name: /Tom Becker/ }));
    const dialog = screen.getByRole('dialog', { name: 'Role on this event' });
    const radio = (name: RegExp) => within(dialog).getByRole('radio', { name }) as HTMLInputElement;
    const arrowTo = (name: RegExp) => {
      fireEvent.keyDown(document.activeElement ?? document.body, { key: 'ArrowUp' });
      fireEvent.click(radio(name));
      radio(name).focus();
    };

    arrowTo(/Can view/);
    arrowTo(/Can edit/);

    expect(patches()).toEqual([]);
    expect(radio(/Can edit/).disabled).toBe(false);
    expect(document.activeElement).toBe(radio(/Can edit/));

    expect(
      await within(dialog).findByText('Saved. Tom Becker can edit now.', {}, { timeout: 2000 }),
    ).toBeDefined();
    expect(patches().map((one) => one.body)).toEqual([{ role: 'can_edit' }]);
    expect(document.activeElement).toBe(radio(/Can edit/));

    radio(/Can view/).focus();
    fireEvent.click(radio(/Can view/));
    await within(dialog).findByText('Saved. Tom Becker can view now.');
    expect(patches().map((one) => one.body)).toEqual([{ role: 'can_edit' }, { role: 'can_view' }]);
    expect(document.activeElement).toBe(radio(/Can view/));
  });

  it('sends nothing when the arrows come back to the role it has', async () => {
    signedIn();
    const sent = await onPeople([TOM]);

    fireEvent.click(within(people()).getByRole('button', { name: /Tom Becker/ }));
    const dialog = screen.getByRole('dialog', { name: 'Role on this event' });
    const radio = (name: RegExp) => within(dialog).getByRole('radio', { name }) as HTMLInputElement;
    fireEvent.keyDown(radio(/Can check guests in/), { key: 'ArrowUp' });
    fireEvent.click(radio(/Can view/));
    fireEvent.keyDown(radio(/Can view/), { key: 'ArrowDown' });
    fireEvent.click(radio(/Can check guests in/));
    await new Promise((resolve) => setTimeout(resolve, 800));

    expect(sent.filter((one) => one.line.startsWith('PATCH '))).toEqual([]);
    expect(within(dialog).queryByText(/Saving/)).toBeNull();
  });

  it('counts 1,200 people in Portuguese as pt-PT writes them, 1200', async () => {
    const crowd = Array.from({ length: 1200 }, (_, n) => person(`g${n}`, `Guest ${n}`, 'can_view'));
    signedIn();
    await onPeople(crowd);
    expect(within(people()).getByText('1,200')).toBeDefined();
    await act(() => i18next.changeLanguage('pt'));

    try {
      expect(document.querySelector('.people-count')?.textContent).toBe('1200');
    } finally {
      await act(() => i18next.changeLanguage('en'));
    }
  });

  it('names a lone owner in the singular', async () => {
    signedIn();
    await onPeople([TOM], {
      'GET /api/events/ev_1/people': () =>
        json({ people: [TOM], owners: ['Folake Adeyemi'], admins: [] }),
    });

    expect(
      await within(people()).findByText('Folake Adeyemi sees every event, as owner of Ìrè Events.'),
    ).toBeDefined();
  });

  it('names a lone admin as admin, when the only owner is suspended', async () => {
    signedIn();
    await onPeople([TOM], {
      'GET /api/events/ev_1/people': () =>
        json({ people: [TOM], owners: [], admins: ['Julien Moreau'] }),
    });

    expect(
      await within(people()).findByText('Julien Moreau sees every event, as admin of Ìrè Events.'),
    ).toBeDefined();
  });

  it('names each role it finds, in the plural where more than one holds it', async () => {
    signedIn();
    await onPeople([TOM], {
      'GET /api/events/ev_1/people': () =>
        json({ people: [TOM], owners: ['Folake Adeyemi', 'Ade Bello'], admins: ['Julien Moreau'] }),
    });

    expect(
      await within(people()).findByText(
        'Folake Adeyemi, Ade Bello and Julien Moreau see every event, as owners and admin of Ìrè Events.',
      ),
    ).toBeDefined();
  });

  it('adds members not yet on the event at the role picked, by keyboard alone', async () => {
    signedIn();
    const sent = await onPeople([TOM], {
      'POST /api/events/ev_1/people': (body) => {
        const { membershipId, role: picked } = body as { membershipId: string; role: string };
        const one = MEMBERS.find((each) => each.membershipId === membershipId);

        return json({ person: person(membershipId.slice(2), one?.name ?? '', picked) }, 201);
      },
    });

    const add = await within(people()).findByRole('button', {
      name: 'Add by name, email or mobile',
    });
    add.focus();
    fireEvent.click(add);
    const dialog = screen.getByRole('dialog', { name: 'Add people' });
    const find = within(dialog).getByRole('textbox', { name: 'Name, email or mobile number' });

    expect(document.activeElement).toBe(find);
    expect(within(dialog).queryByRole('checkbox', { name: /Tom Becker/ })).toBeNull();
    expect(within(dialog).queryByRole('checkbox', { name: /Folake Adeyemi/ })).toBeNull();
    expect(
      within(dialog)
        .getAllByRole('checkbox')
        .map((box) => box.closest('label')?.textContent),
    ).toEqual(['JMJulien Moreau', 'KMKofi Mensah', 'PSPriya Shah', 'SBSade Bello']);
    expect(
      (within(dialog).getByRole('radio', { name: /Can view/ }) as HTMLInputElement).checked,
    ).toBe(true);
    expect(within(dialog).getByRole('button', { name: 'Add' }).getAttribute('aria-disabled')).toBe(
      'true',
    );

    fireEvent.change(find, { target: { value: 'zz' } });
    expect(within(dialog).getByText('Nobody in Ìrè Events matches “zz”.')).toBeDefined();

    fireEvent.change(find, { target: { value: '' } });
    fireEvent.click(within(dialog).getByRole('radio', { name: /Can edit/ }));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Kofi Mensah/ }));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Sade Bello/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));

    expect(await screen.findByText('2 people can edit now.')).toBeDefined();
    expect(
      sent.filter((one) => one.line === 'POST /api/events/ev_1/people').map((one) => one.body),
    ).toEqual([
      { membershipId: 'm_kofi', role: 'can_edit' },
      { membershipId: 'm_sade', role: 'can_edit' },
    ]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(add);
  });

  it('lists the people a half-failed batch added, and keeps the rest ticked', async () => {
    signedIn();
    await onPeople([TOM], {
      'POST /api/events/ev_1/people': (body) => {
        const { membershipId } = body as { membershipId: string };
        if (membershipId === 'm_sade') throw new TypeError('offline');

        return json({ person: person('kofi', 'Kofi Mensah', 'can_view') }, 201);
      },
    });

    fireEvent.click(
      await within(people()).findByRole('button', { name: 'Add by name, email or mobile' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Add people' });
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Kofi Mensah/ }));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Sade Bello/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));

    expect(
      await within(dialog).findByText(
        'Adding did not work. Nobody else was added. Try again in a moment.',
      ),
    ).toBeDefined();
    expect(within(people()).getByText('Kofi Mensah')).toBeDefined();
    expect(within(dialog).queryByRole('checkbox', { name: /Kofi Mensah/ })).toBeNull();
    expect(
      (within(dialog).getByRole('checkbox', { name: /Sade Bello/ }) as HTMLInputElement).checked,
    ).toBe(true);
  });

  it('says why the API refused an add, in its own words', async () => {
    signedIn();
    await onPeople([TOM], {
      'POST /api/events/ev_1/people': () =>
        json(
          {
            type: 'https://soirely.com/errors/validation_failed',
            title: 'Some of the information provided is not valid.',
            status: 422,
            violations: [
              {
                propertyPath: 'membershipId',
                message: 'This person is already on this event.',
                code: 'validation_failed',
              },
            ],
          },
          422,
        ),
    });

    fireEvent.click(
      await within(people()).findByRole('button', { name: 'Add by name, email or mobile' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Add people' });
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Kofi Mensah/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));

    expect(await within(dialog).findByText('This person is already on this event.')).toBeDefined();
  });

  it('keeps Tab inside an open dialog, and asks before discarding a tick', async () => {
    signedIn();
    await onPeople([TOM]);

    fireEvent.click(
      await within(people()).findByRole('button', { name: 'Add by name, email or mobile' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Add people' });
    const cancel = within(dialog).getByRole('button', { name: 'Cancel' });
    const last = within(dialog).getByRole('checkbox', { name: /Sade Bello/ });
    last.focus();
    fireEvent.keyDown(document, { key: 'Tab' });

    expect(document.activeElement).toBe(cancel);

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });

    expect(document.activeElement).toBe(last);

    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Kofi Mensah/ }));
    fireEvent.keyDown(document, { key: 'Escape' });

    const ask = screen.getByRole('alertdialog', { name: 'Discard your changes?' });
    const keep = within(ask).getByRole('button', { name: 'Keep adding' });
    const discard = within(ask).getByRole('button', { name: 'Discard' });
    discard.focus();
    fireEvent.keyDown(document, { key: 'Tab' });

    expect(document.activeElement).toBe(keep);

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });

    expect(document.activeElement).toBe(discard);
  });

  it('asks before discarding a role picked and nothing else', async () => {
    signedIn();
    await onPeople([TOM]);

    fireEvent.click(
      await within(people()).findByRole('button', { name: 'Add by name, email or mobile' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Add people' });
    fireEvent.click(within(dialog).getByRole('radio', { name: /Can edit/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(screen.getByRole('alertdialog', { name: 'Discard your changes?' })).toBeDefined();
  });

  it('closes on Cancel without asking when only a name was typed', async () => {
    signedIn();
    await onPeople([TOM]);

    const add = await within(people()).findByRole('button', {
      name: 'Add by name, email or mobile',
    });
    add.focus();
    fireEvent.click(add);
    const dialog = screen.getByRole('dialog', { name: 'Add people' });
    fireEvent.change(
      within(dialog).getByRole('textbox', { name: 'Name, email or mobile number' }),
      {
        target: { value: 'Kofi' },
      },
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(add));
  });

  it('names the way back by the first name, and keeps the title’s full name', async () => {
    const long = person('max', 'Maximiliana Fernández-Castellanos de la Vega', 'can_view');
    const word = person('olu', 'Oluwatobilobaoluwadamilareadebayoakinola', 'can_view');
    signedIn();
    await onPeople([PRIYA, long, word]);

    fireEvent.click(within(people()).getByRole('button', { name: /Maximiliana/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove from this event…' }));
    const ask = screen.getByRole('alertdialog', {
      name: 'Remove Maximiliana Fernández-Castellanos de la Vega from this event?',
    });

    expect(within(ask).getByRole('button', { name: 'Keep Maximiliana' })).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep Maximiliana' }));
    fireEvent.keyDown(document, { key: 'Escape' });

    fireEvent.click(within(people()).getByRole('button', { name: /Oluwatobiloba/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove from this event…' }));

    expect(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Keep Oluwatobilobaoluwadamilareadebayoakinola',
      }),
    ).toBeDefined();
  });

  it('keeps Tab inside the ask before removing, never in the dialog behind it', async () => {
    signedIn();
    await onPeople([PRIYA, TOM]);

    fireEvent.click(within(people()).getByRole('button', { name: /Tom Becker/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove from this event…' }));
    const ask = screen.getByRole('alertdialog', { name: 'Remove Tom Becker from this event?' });

    await waitFor(() =>
      expect(document.activeElement).toBe(within(ask).getByRole('button', { name: 'Keep Tom' })),
    );
    const keep = within(ask).getByRole('button', { name: 'Keep Tom' });
    const remove = within(ask).getByRole('button', { name: 'Remove' });
    remove.focus();
    fireEvent.keyDown(document, { key: 'Tab' });

    expect(document.activeElement).toBe(keep);

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });

    expect(document.activeElement).toBe(remove);
  });

  it('says it could not load, and loads again on Try again', async () => {
    signedIn();
    let calls = 0;
    await onPeople([TOM], {
      'GET /api/events/ev_1/people': () => {
        calls += 1;
        return calls === 1 ? json({}, 500) : json({ people: [TOM], owners: [], admins: [] });
      },
    }).catch(() => undefined);

    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(within(people()).getByText('Tom Becker')).toBeDefined());
  });
});

describe('coming back to People while offline (sc-65646)', () => {
  it('shows the people as this tab last loaded them, a change made since included', async () => {
    signedIn();
    let online = true;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
      if (!online) throw new TypeError('Failed to fetch');
      if (line === 'GET /api/events/ev_1') return json({ event: EVENT });
      if (line === 'GET /api/events/ev_1/people')
        return json({ people: [TOM], owners: ['Folake Adeyemi'], admins: ['Julien Moreau'] });
      if (line === 'GET /api/events/ev_1/door-codes') return json({ doorCodes: [], shifts: [] });
      if (line === 'GET /api/events/ev_1/people/addable') return json({ members: [] });
      if (line === 'PATCH /api/events/ev_1/people/p_tom')
        return json({ person: { ...TOM, role: 'can_edit' } });

      return json({});
    });
    const router = createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1/people'] });
    render(<RouterProvider router={router} />);
    await peopleShown();

    fireEvent.click(within(people()).getByRole('button', { name: /Tom Becker/ }));
    const dialog = screen.getByRole('dialog', { name: 'Role on this event' });
    fireEvent.click(within(dialog).getByRole('radio', { name: /Can edit/ }));
    await waitFor(() =>
      expect(
        (within(dialog).getByRole('radio', { name: /Can edit/ }) as HTMLInputElement).checked,
      ).toBe(true),
    );

    await act(() => router.navigate('/app/events/ev_1/guests'));
    online = false;
    await act(() => router.navigate('/app/events/ev_1/people'));

    expect(await within(people()).findByText(/^Can edit/)).toBeDefined();
    expect(within(people()).getByRole('button', { name: /Tom Becker/ })).toBeDefined();
    expect(
      screen.queryByText(
        'We could not load the people on this event. Check your connection and try again.',
      ),
    ).toBeNull();
  });
});

describe('People keeping up while it is open (sc-72)', () => {
  it('lists someone who joins by a door code within 10 seconds, reading the codes first, with a dialog left open', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      signedIn();
      const rows = [PRIYA, TOM];
      const sent = await onPeople(rows);
      fireEvent.click(within(people()).getByRole('button', { name: /Tom Becker/ }));
      const before = sent.length;

      rows.push({ ...outsider('kemi', { name: 'Kemi Ade' }, 'can_view'), doorCode: 'K7P2QX9M' });
      await act(() => vi.advanceTimersByTimeAsync(10_000));

      expect(within(people()).getByRole('button', { name: /Kemi Ade.*Door code/ })).toBeDefined();
      expect(screen.getByRole('dialog', { name: 'Role on this event' })).toBeDefined();
      const reads = sent.slice(before).map((one) => one.line);
      expect(reads.slice(0, 2)).toEqual([
        'GET /api/events/ev_1/door-codes',
        'GET /api/events/ev_1/people',
      ]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('People from outside the organisation (sc-71)', () => {
  readAddressesInline();

  it('tags them, and lists someone not joined yet by the address an owner added', async () => {
    signedIn();
    await onPeople([
      ANA,
      outsider('kemi', { name: 'Kemi Okafor' }, 'can_check_in'),
      outsider('sade', { address: 'sade@thelandmark.example' }, 'can_view'),
    ]);

    expect(within(people()).getAllByText('Outside Ìrè Events')).toHaveLength(2);
    expect(within(people()).getByText('Kemi Okafor')).toBeDefined();
    expect(
      within(people()).getByRole('button', { name: /^sade@thelandmark\.example/u }),
    ).toBeDefined();
  });

  it('says Not joined yet to whoever is not given the address', async () => {
    signedIn(MEMBER, 'u_ana');
    await onPeople([ANA, outsider('sade', { address: null }, 'can_view')], {}, 'u_ana');

    expect(within(people()).getByText('Not joined yet')).toBeDefined();
  });

  it('keeps Lead for members, says when their access ends, and how removal lands', async () => {
    signedIn();
    await onPeople([outsider('kemi', { name: 'Kemi Okafor' }, 'can_check_in')]);

    fireEvent.click(within(people()).getByRole('button', { name: /Kemi Okafor/ }));
    const dialog = screen.getByRole('dialog', { name: 'Role on this event' });

    expect(within(dialog).getByText('From outside Ìrè Events')).toBeDefined();
    expect(within(dialog).getByText('Their access ends when the event does.')).toBeDefined();
    expect((within(dialog).getByRole('radio', { name: /Lead/ }) as HTMLInputElement).disabled).toBe(
      true,
    );
    expect(within(dialog).getByText('For members of Ìrè Events only.')).toBeDefined();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove from this event…' }));

    expect(screen.getByText('Their access ends on their next request.')).toBeDefined();
  });

  it('offers someone from outside the service levels under their own heading, and saves one (sc-4002)', async () => {
    signedIn();
    const sent = await onPeople([outsider('kemi', { name: 'Kemi Okafor' }, 'can_view')], {
      'PATCH /api/events/ev_1/people/p_kemi': () =>
        json({ person: outsider('kemi', { name: 'Kemi Okafor' }, 'can_work_floor') }),
    });

    fireEvent.click(within(people()).getByRole('button', { name: /Kemi Okafor/ }));
    const dialog = screen.getByRole('dialog', { name: 'Role on this event' });

    expect(within(dialog).getByText('For the service')).toBeDefined();
    expect(
      within(dialog).getByText(
        'The service levels open only the service. None of them sees contact details or the budget.',
      ),
    ).toBeDefined();
    expect(
      within(dialog)
        .getAllByRole('radio')
        .map((radio) => (radio as HTMLInputElement).value),
    ).toEqual([
      'lead',
      'can_edit',
      'can_view',
      'can_check_in',
      'can_work_floor',
      'can_work_pass',
      'can_run_floor',
    ]);
    expect(
      within(dialog).getByText('Marks plates and requests at their own tables.'),
    ).toBeDefined();

    fireEvent.click(within(dialog).getByRole('radio', { name: /Can work the floor/ }));

    expect(
      await within(dialog).findByText('Saved. Kemi Okafor can work the floor now.'),
    ).toBeDefined();
    expect(sent.find((one) => one.line === 'PATCH /api/events/ev_1/people/p_kemi')?.body).toEqual({
      role: 'can_work_floor',
    });
  });

  it('never offers a member the service levels (sc-4002)', async () => {
    signedIn();
    await onPeople([PRIYA, TOM]);

    fireEvent.click(within(people()).getByRole('button', { name: /Tom Becker/ }));
    const dialog = screen.getByRole('dialog', { name: 'Role on this event' });

    expect(within(dialog).queryByText('For the service')).toBeNull();
    expect(within(dialog).queryByRole('radio', { name: /Can work the floor/ })).toBeNull();
  });

  it('gives someone added from outside a service level, never a ticked member (sc-4002, #93365)', async () => {
    signedIn();
    const sent = await onPeople([TOM], {
      'POST /api/events/ev_1/people': () =>
        json({ person: outsider('new', { address: 'kemi@example.com' }, 'can_work_floor') }, 201),
    });

    fireEvent.click(
      await within(people()).findByRole('button', { name: 'Add by name, email or mobile' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Add people' });
    const find = within(dialog).getByRole('textbox', { name: 'Name, email or mobile number' });

    expect(within(dialog).queryByText('For the service')).toBeNull();

    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Kofi Mensah/ }));
    fireEvent.change(find, { target: { value: 'kemi@example.com' } });

    expect(within(dialog).getByText('For the service')).toBeDefined();
    expect(
      (within(dialog).getByRole('radio', { name: /Can work the floor/ }) as HTMLInputElement)
        .disabled,
    ).toBe(true);
    expect(
      within(dialog).getAllByText('For someone from outside only. Untick the members to give it.'),
    ).toHaveLength(3);

    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Kofi Mensah/ }));
    fireEvent.click(within(dialog).getByRole('radio', { name: /Can work the floor/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));

    expect(await screen.findByText('kemi@example.com can work the floor now.')).toBeDefined();
    expect(sent.find((one) => one.line === 'POST /api/events/ev_1/people')?.body).toEqual({
      address: 'kemi@example.com',
      role: 'can_work_floor',
      jobLabel: null,
    });
  });

  it('keeps members off while a service level is picked (sc-4002)', async () => {
    signedIn();
    await onPeople([TOM]);

    fireEvent.click(
      await within(people()).findByRole('button', { name: 'Add by name, email or mobile' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Add people' });
    const find = within(dialog).getByRole('textbox', { name: 'Name, email or mobile number' });
    fireEvent.change(find, { target: { value: 'kemi@example.com' } });
    fireEvent.click(within(dialog).getByRole('radio', { name: /Can run the floor/ }));
    fireEvent.change(find, { target: { value: '' } });

    expect(
      within(dialog).getByText(
        'Members take one of the four roles above. Pick one to add them as well.',
      ),
    ).toBeDefined();
    for (const box of within(dialog).getAllByRole('checkbox')) {
      expect((box as HTMLInputElement).disabled).toBe(true);
    }
    expect(within(dialog).getByRole('button', { name: 'Add' }).getAttribute('aria-disabled')).toBe(
      'true',
    );

    fireEvent.click(within(dialog).getByRole('radio', { name: /Can view/ }));

    expect(within(dialog).queryByText('For the service')).toBeNull();
  });

  it('adds someone by email address with a job label', async () => {
    signedIn();
    const sent = await onPeople([TOM], {
      'POST /api/events/ev_1/people': () =>
        json(
          {
            person: {
              ...outsider('new', { address: 'kemi@example.com' }, 'can_check_in'),
              jobLabel: 'Bar',
            },
          },
          201,
        ),
    });

    fireEvent.click(
      await within(people()).findByRole('button', { name: 'Add by name, email or mobile' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Add people' });
    fireEvent.click(within(dialog).getByRole('radio', { name: /Can check guests in/ }));
    fireEvent.change(
      within(dialog).getByRole('textbox', { name: 'Name, email or mobile number' }),
      {
        target: { value: 'Kemi@Example.com' },
      },
    );

    expect(within(dialog).getByRole('region', { name: 'From outside Ìrè Events' })).toBeDefined();

    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Job label (optional)' }), {
      target: { value: 'Bar' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));

    expect(
      await within(people()).findByRole('button', { name: /^kemi@example\.com/u }),
    ).toBeDefined();
    expect(sent.find((one) => one.line === 'POST /api/events/ev_1/people')?.body).toEqual({
      address: 'kemi@example.com',
      role: 'can_check_in',
      jobLabel: 'Bar',
    });
  });

  it('reads a mobile number for the organisation’s country, and says what it cannot use', async () => {
    signedIn();
    await onPeople([TOM]);

    fireEvent.click(
      await within(people()).findByRole('button', { name: 'Add by name, email or mobile' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Add people' });
    const find = within(dialog).getByRole('textbox', { name: 'Name, email or mobile number' });
    fireEvent.change(find, { target: { value: '0803 123 4567' } });

    expect(within(dialog).getByText('+234 803 123 4567')).toBeDefined();

    fireEvent.change(find, { target: { value: 'kemi@' } });

    expect(
      within(dialog).getByText('That is not an email address or a mobile number we can use.'),
    ).toBeDefined();
  });

  it('keeps Lead for members when an address is typed', async () => {
    signedIn();
    await onPeople([TOM]);

    fireEvent.click(
      await within(people()).findByRole('button', { name: 'Add by name, email or mobile' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Add people' });
    fireEvent.click(within(dialog).getByRole('radio', { name: /Lead/ }));
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Name' }), {
      target: { value: 'kemi@example.com' },
    });

    expect(within(dialog).getByText('For members of Ìrè Events only.')).toBeDefined();
    expect(
      within(dialog).getByText('Pick another role to add someone from outside.'),
    ).toBeDefined();
    expect(within(dialog).queryByRole('region', { name: 'From outside Ìrè Events' })).toBeNull();
  });

  it('says the API’s refusal of a member’s address in its own words', async () => {
    signedIn();
    await onPeople([TOM], {
      'POST /api/events/ev_1/people': () =>
        json(
          {
            type: 'https://soirely.com/errors/already_a_member',
            title: 'Kofi Mensah is a member of Ìrè Events already. Add them from In Ìrè Events.',
            status: 409,
          },
          409,
        ),
    });

    fireEvent.click(
      await within(people()).findByRole('button', { name: 'Add by name, email or mobile' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Add people' });
    fireEvent.change(
      within(dialog).getByRole('textbox', { name: 'Name, email or mobile number' }),
      {
        target: { value: 'kofi@ire.events' },
      },
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));

    expect(
      await within(dialog).findByText(
        'Kofi Mensah is a member of Ìrè Events already. Add them from In Ìrè Events.',
      ),
    ).toBeDefined();
  });
});

describe('People opens on its own title under the crumb, as Guests does (sc-69635)', () => {
  it('reads Events, the event and People in the crumb, with People as the only h1 and no event top', async () => {
    signedIn();
    await onPeople([TOM, PRIYA]);

    const crumb = screen.getByRole('navigation', { name: 'Breadcrumb' });
    const parts = within(crumb).getAllByRole('listitem');
    expect(parts.map((part) => part.textContent)).toEqual(['Events', EVENT.name, 'People']);
    expect(within(parts[0]!).getByRole('link').getAttribute('href')).toBe('/app/events');
    expect(within(parts[1]!).getByRole('link').getAttribute('href')).toBe('/app/events/ev_1');
    expect(parts[1]!.getAttribute('aria-current')).toBeNull();
    expect(parts[2]!.getAttribute('aria-current')).toBe('page');
    expect(within(parts[2]!).queryByRole('link')).toBeNull();
    expect(crumb.closest('.ev-crumb-row')?.querySelector('.notifications')).not.toBeNull();

    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings.map((one) => one.textContent)).toEqual(['People']);
    expect(headings[0]!.getAttribute('tabindex')).toBe('-1');
    expect(screen.queryByRole('heading', { name: EVENT.name })).toBeNull();
    expect(screen.queryByText('Live')).toBeNull();
    expect(screen.queryByRole('button', { name: /Make live|Duplicate/u })).toBeNull();
    expect(people().closest('.card')).toBeNull();
  });

  it('keeps the crumb and the title while People loads and when it fails, with no event top', async () => {
    signedIn();
    await onPeople([TOM], { 'GET /api/events/ev_1/people': () => json({}, 500) }).catch(
      () => undefined,
    );

    await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' }).textContent).toContain('People');
    expect(screen.getAllByRole('heading', { level: 1 }).map((one) => one.textContent)).toEqual([
      'People',
    ]);
    expect(screen.queryByRole('heading', { name: EVENT.name })).toBeNull();
  });

  it('keeps focus on the People title once the list arrives, coming from the sidebar', async () => {
    signedIn();
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
      if (line === 'GET /api/events/ev_1') return json({ event: EVENT });
      if (line === 'GET /api/events/ev_1/people') {
        await held;
        return json({ people: [TOM], owners: ['Folake Adeyemi'], admins: [] });
      }
      if (line === 'GET /api/events/ev_1/door-codes') return json({ doorCodes: [], shifts: [] });
      if (line === 'GET /api/events/ev_1/people/addable') return json({ members: [] });

      return json({});
    });
    render(
      <RouterProvider
        router={createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1/guests'] })}
      />,
    );
    await screen.findByRole('heading', { level: 1, name: 'Guests' });

    fireEvent.click(
      within(document.querySelector<HTMLElement>('.shell-sidebar')!).getByRole('link', {
        name: 'People',
      }),
    );
    const title = await screen.findByRole('heading', { level: 1, name: 'People' });
    await waitFor(() => expect(document.activeElement).toBe(title));

    await act(async () => release());
    await peopleShown();

    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'People' }));
    expect(title.isConnected).toBe(true);
  });

  it('starts the crumb at the event for an account with no organisation (sc-71)', async () => {
    reader = IRE;
    __setSessionState({
      status: 'signedIn',
      session: {
        name: 'Bisi Adebayo',
        email: 'bisi@lagoslights.example',
        verified: true,
        complete: true,
        awaiting: null,
        providers: [],
        userId: 'u_bisi',
        needsOrganisation: false,
        hasPassword: true,
        organisation: null,
        organisations: [],
        organisationCountry: null,
        timezone: null,
        waitingFor: null,
        outsideEvents: [
          {
            id: 'ev_1',
            name: EVENT.name,
            organisationName: 'Ìrè Events',
            role: 'can_view',
            jobLabel: null,
            startsAt: EVENT.startsAt,
            endsAt: EVENT.endsAt,
            timeZone: 'Europe/Lisbon',
          },
        ],
      },
    });
    await onPeople([TOM], {
      'GET /api/events/ev_1': () =>
        json({ event: { ...EVENT, permissions: ON_THE_EVENT.can_view } }),
    });

    const crumb = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(
      within(crumb)
        .getAllByRole('listitem')
        .map((part) => part.textContent),
    ).toEqual([EVENT.name, 'People']);
    expect(within(crumb).queryByRole('link', { name: 'Events' })).toBeNull();
    expect(screen.getAllByRole('heading', { level: 1 }).map((one) => one.textContent)).toEqual([
      'People',
    ]);
  });
});

describe('Staff links on People (sc-3912)', () => {
  it('lists each person with a live staff link once, after the people, opening nothing, with Not signed in yet until they sign in', async () => {
    signedIn();
    await onPeople([TOM], {
      'GET /api/events/ev_1/people': () =>
        json({
          people: [TOM],
          owners: [],
          admins: [],
          staffLinks: [
            {
              id: 'st_grace',
              name: 'Grace Okon',
              job: 'Waiter',
              access: 'view',
              endsAt: '2030-11-15T03:00:00+01:00',
              signedIn: false,
            },
            {
              id: 'st_tolu',
              name: 'Tolu Bello',
              job: 'Door',
              access: 'check_in',
              endsAt: '2030-11-14T23:00:00+01:00',
              signedIn: true,
            },
          ],
        }),
    });

    const rows = within(people()).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(rows[1]?.textContent).toBe(
      'Staff link · Grace Okon · Waiter · ends 03:00 on Friday, Nov 15Not signed in yetCan view',
    );
    expect(rows[2]?.textContent).toBe(
      'Staff link · Tolu Bello · Door · ends 23:00Can check guests in',
    );
    expect(within(rows[1] as HTMLElement).queryByRole('button')).toBeNull();
    expect(within(people()).getByText('3')).toBeDefined();
  });
});

describe('an outsider’s address breaks after its @, never inside its domain (sc-91529)', () => {
  readAddressesInline();

  const UNBROKEN = 'fundacaocomunitariadeoyoeartescontemporaneas@soirely.test';

  function wholeIn(place: HTMLElement): HTMLElement {
    const shown = place.querySelector<HTMLElement>('.whole-address');
    if (shown == null) throw new Error('No whole address here');

    return shown;
  }

  it('reads the address as typed in the row, the dialog and the Remove ask, with breaks put in and nothing else', async () => {
    signedIn();
    await onPeople([TOM, outsider('fun', { address: UNBROKEN }, 'can_view')]);

    const row = within(people()).getByRole('button', { name: new RegExp(`^${UNBROKEN}`, 'u') });
    expect(wholeIn(row).textContent).toBe(UNBROKEN);
    expect(wholeIn(row).querySelector('.whole-address-domain')?.textContent).toBe('soirely.test');

    fireEvent.click(row);
    const dialog = screen.getByRole('dialog', { name: 'Role on this event' });
    expect(wholeIn(dialog).textContent).toBe(UNBROKEN);
    expect(wholeIn(dialog).querySelector('.whole-address-at')?.textContent).toBe('s@');
    expect(wholeIn(dialog).querySelectorAll('wbr').length).toBeGreaterThan(0);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove from this event…' }));
    const ask = screen.getByRole('alertdialog', { name: `Remove ${UNBROKEN} from this event?` });
    expect(ask.querySelector('h2')?.textContent).toBe(`Remove ${UNBROKEN} from this event?`);
    expect(wholeIn(ask).querySelector('.whole-address-domain')?.textContent).toBe('soirely.test');
  });

  it('asks in French around the whole address', async () => {
    signedIn();
    await onPeople([TOM, outsider('amaka', { address: 'amaka.outside@soirely.test' }, 'can_view')]);
    await act(() => i18next.changeLanguage('fr'));

    try {
      fireEvent.click(
        within(people()).getByRole('button', { name: /^amaka\.outside@soirely\.test/u }),
      );
      fireEvent.click(screen.getByRole('button', { name: /^Retirer de cet événement/u }));
      const ask = screen.getByRole('alertdialog', {
        name: 'Retirer amaka.outside@soirely.test de cet événement\u00a0?',
      });
      expect(wholeIn(ask).textContent).toBe('amaka.outside@soirely.test');
    } finally {
      await act(() => i18next.changeLanguage('en'));
    }
  });

  it('leaves a mobile number and a joined name as they read', async () => {
    signedIn();
    await onPeople([TOM, outsider('ngozi', { address: '+2348031234567' }, 'can_view')]);

    expect(within(people()).getByRole('button', { name: /^\+234 803 123 4567/u })).toBeDefined();
    expect(people().querySelector('.whole-address')).toBeNull();

    fireEvent.click(within(people()).getByRole('button', { name: /^Tom Becker/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove from this event…' }));
    const ask = screen.getByRole('alertdialog', { name: 'Remove Tom Becker from this event?' });
    expect(ask.querySelector('.whole-address')).toBeNull();
  });

  it.each([
    ['an address', 'amaka.outside@soirely.test', /^amaka\.outside@soirely\.test/u],
    ['a mobile number', '+2348031234567', /^\+234 803 123 4567/u],
    ['nothing the viewer may see', null, /^Not joined yet/u],
  ])(
    'keeps someone with no account name by Keep them, given %s (sc-91678)',
    async (_, address, row) => {
      signedIn();
      await onPeople([TOM, outsider('amaka', { address }, 'can_view')]);

      fireEvent.click(within(people()).getByRole('button', { name: row }));
      fireEvent.click(screen.getByRole('button', { name: 'Remove from this event…' }));
      const ask = screen.getByRole('alertdialog');
      const keep = within(ask).getByRole('button', { name: 'Keep them' });
      expect(keep.textContent).toBe('Keep them');
      expect(
        within(ask).queryByRole('button', { name: /^Keep \+|^Keep amaka|^Keep Not/u }),
      ).toBeNull();

      fireEvent.click(keep);

      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(screen.getByRole('dialog', { name: 'Role on this event' })).toBeDefined();
    },
  );

  it('keeps someone with no account name by Ne pas retirer in French (sc-91678)', async () => {
    signedIn();
    await onPeople([TOM, outsider('ngozi', { address: '+2348031234567' }, 'can_view')]);
    await act(() => i18next.changeLanguage('fr'));

    try {
      fireEvent.click(within(people()).getByRole('button', { name: /^\+234 803 123 4567/u }));
      fireEvent.click(screen.getByRole('button', { name: /^Retirer de cet événement/u }));
      const ask = screen.getByRole('alertdialog');
      expect(within(ask).getByRole('button', { name: 'Ne pas retirer' })).toBeDefined();
    } finally {
      await act(() => i18next.changeLanguage('en'));
    }
  });
});
