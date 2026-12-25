import type { CoveredRecord, TheirDataPage } from '@soirely/api-client';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setSessionState, type Session } from '../../../session.ts';
import { membership } from '../../../test-memberships.ts';
import { cssRule, stylesheet } from '../../../test-styles.ts';
import { atWideWidth } from '../../../test-widths.ts';
import { routes } from '../../index.tsx';
import { coveredTitles } from './theirData.ts';

const MEMBER = membership({
  role: { id: 'role_3', seededAs: 'member', name: null },
  permissions: ['events.read'],
});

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

const record = (id: string, more: Partial<CoveredRecord> = {}): CoveredRecord => ({
  id,
  name: 'Dr Emeka Nwosu',
  eventId: 'evt_1',
  eventName: 'Ireti at 40',
  eventDate: '2026-11-13',
  match: 'email',
  companionOf: null,
  deletedEvent: false,
  ...more,
});

const COVERED: TheirDataPage = {
  erased: false,
  erasing: false,
  erasedAt: null,
  records: [
    record('g1'),
    record('g2', { name: 'Adanna Nwosu', match: null, companionOf: 'Dr Emeka Nwosu' }),
    record('g3', {
      name: 'Emeka Nwosu',
      eventId: 'evt_2',
      eventName: 'Bola’s 60th',
      eventDate: '2026-08-08',
      match: 'mobile',
      deletedEvent: true,
    }),
  ],
  events: 2,
  export: null,
};

const CHANGED: TheirDataPage = {
  ...COVERED,
  records: [
    ...COVERED.records,
    record('g4', { name: 'Emeka N.', eventId: 'evt_3', eventName: 'Kemi’s baby shower' }),
  ],
  events: 3,
};

function household(holder: string, names: readonly (string | null)[]): CoveredRecord[] {
  return [
    record('holder', { name: holder }),
    ...names.map((name, index) =>
      record(`companion-${index}`, { name, match: null, companionOf: holder }),
    ),
  ];
}

describe('Their data row titles', () => {
  const holder = 'Alhaji Musa Bello';
  const guestOf = 'Guest of Alhaji Musa Bello';

  it.each([
    { names: [null, 'Hauwa Bello', null], titles: [guestOf, 'Hauwa Bello', `${guestOf} · 2`] },
    {
      names: ['Hauwa Bello', 'Amina Bello', null],
      titles: ['Hauwa Bello', 'Amina Bello', guestOf],
    },
    { names: [null, null], titles: [guestOf, `${guestOf} · 2`] },
    { names: [null, 'Hauwa Bello', '  '], titles: [guestOf, 'Hauwa Bello', `${guestOf} · 2`] },
  ])('names the companion rows for $names', ({ names, titles }) => {
    const records = household(holder, names);

    expect(coveredTitles(i18next.t, { ...COVERED, records })).toEqual([holder, ...titles]);
  });

  it('starts numbering again for a different holder with the same name at the same event', () => {
    const records = [
      ...household(holder, [null, null]),
      record('another-holder', { name: holder }),
      record('another-companion', { name: null, match: null, companionOf: holder }),
    ];

    expect(coveredTitles(i18next.t, { ...COVERED, records })).toEqual([
      holder,
      guestOf,
      `${guestOf} · 2`,
      holder,
      guestOf,
    ]);
  });

  it.each([
    { names: ['Obi Eze', 'Ada Eze', null], titles: ['Obi Eze', 'Ada Eze', 'Guest of Ngozi Eze'] },
    { names: [null, null], titles: ['Guest of Ngozi Eze', 'Guest of Ngozi Eze · 2'] },
  ])('keeps the companion titles for $names while erasing', ({ names, titles }) => {
    const records = household('Ngozi Eze', names);

    expect(coveredTitles(i18next.t, { ...COVERED, records, erasing: true })).toEqual([
      'Ngozi Eze',
      ...titles,
    ]);
  });

  it('shows Erased guest when the erasure has finished', () => {
    const records = [
      record('holder', { name: null }),
      record('companion', { name: null, companionOf: holder }),
    ];

    expect(coveredTitles(i18next.t, { ...COVERED, records, erased: true })).toEqual([
      'Erased guest',
      'Erased guest',
    ]);
  });
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function problem(code: string, status: number, members: Record<string, unknown> = {}): Response {
  return new Response(
    JSON.stringify({ type: `https://soirely.com/errors/${code}`, title: code, status, ...members }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

function answering(answers: Record<string, (body: unknown) => Response>) {
  const sent: { line: string; body: unknown }[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const line = `${init?.method ?? 'GET'} ${url.pathname}`;
    const body = init?.body == null ? null : (JSON.parse(String(init.body)) as unknown);
    sent.push({ line: `${line}${url.search}`, body });
    const answer = answers[line];
    if (answer == null) throw new TypeError('Failed to fetch');

    return answer(body);
  });

  return sent;
}

function open() {
  return render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: ['/app/settings/data-and-control/guest-request'],
      })}
    />,
  );
}

const FIND = 'GET /api/orgs/org_1/their-data';
const EXPORT = 'POST /api/orgs/org_1/their-data/exports';
const ERASE = 'POST /api/orgs/org_1/their-data/erasures';

function find(typed: string): void {
  fireEvent.change(screen.getByLabelText('Their email address or mobile number'), {
    target: { value: typed },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Find their records' }));
}

beforeEach(() => {
  atWideWidth();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Data and control › A guest’s request (sc-30193)', () => {
  it('catches a blank and a malformed entry before anything is sent', async () => {
    signedIn();
    const sent = answering({});
    open();
    await screen.findByRole('heading', { name: 'A guest’s request' });

    find('   ');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Enter their email address or mobile number.',
    );
    find('emeka nwosu');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Enter an email address, or a mobile number with its country code.',
    );
    expect(sent.filter((one) => one.line.startsWith(FIND))).toHaveLength(0);
  });

  it('says so when nobody has that address', async () => {
    signedIn();
    answering({ [FIND]: () => json({ ...COVERED, records: [], events: 0 }) });
    open();
    await screen.findByRole('heading', { name: 'A guest’s request' });

    find('nobody@example.com');

    expect(
      await screen.findByText(/No guest in .* has that email address or mobile number\./),
    ).toBeDefined();
  });

  it('shows every covered record by what matched, a companion and a deleted event, from a find', async () => {
    signedIn();
    const sent = answering({ [FIND]: () => json(COVERED) });
    open();
    await screen.findByRole('heading', { name: 'A guest’s request' });

    find(' emeka.nwosu@nhs.net ');

    expect(await screen.findByRole('heading', { name: 'Their data' })).toBeDefined();
    expect(sent.at(-1)?.line).toBe(`${FIND}?contact=emeka.nwosu%40nhs.net`);
    expect(screen.getByText(/3 records, on 2 events\./)).toBeDefined();
    expect(screen.getByText('Companion of Dr Emeka Nwosu')).toBeDefined();
    expect(screen.getByText('Deleted event')).toBeDefined();
    expect(screen.getByText(/Ireti at 40 · .* · Same email address/)).toBeDefined();
    expect(screen.getByText(/Bola’s 60th · .* · Same mobile number/)).toBeDefined();
  });

  it('shows the demo household titles and subtitles in the covered set and erase question', async () => {
    signedIn();
    const records = household('Dr Emeka Nwosu', [null, 'Chiamaka Nwosu', '  ']);
    answering({ [FIND]: () => json({ ...COVERED, records, events: 1 }) });
    open();
    await screen.findByRole('heading', { name: 'A guest’s request' });
    find('emeka.nwosu@nhs.net');

    const titles = ['Guest of Dr Emeka Nwosu', 'Chiamaka Nwosu', 'Guest of Dr Emeka Nwosu · 2'];
    const section = await screen.findByRole('region', { name: 'Their data' });
    const rows = within(section).getAllByRole('listitem').slice(1);
    expect(rows.map((row) => row.querySelector('.desk-row-name')?.textContent)).toEqual(titles);
    expect(within(section).getAllByText('Companion of Dr Emeka Nwosu')).toHaveLength(3);

    fireEvent.click(within(section).getByRole('button', { name: 'Erase from every event…' }));

    const ask = await screen.findByRole('alertdialog');
    expect(within(ask).getByRole('heading').textContent).toBe(
      'Erase Dr Emeka Nwosu from every event?',
    );
    expect(
      within(ask)
        .getAllByRole('listitem')
        .slice(1)
        .map((row) => row.querySelector('.desk-row-name')?.textContent),
    ).toEqual(titles);
  });

  it('shows the records a request covers now, with the changed line, when an export is refused 409', async () => {
    signedIn();
    const sent = answering({
      [FIND]: () => json(COVERED),
      [EXPORT]: () => problem('covered_records_changed', 409, { page: CHANGED }),
    });
    open();
    await screen.findByRole('heading', { name: 'A guest’s request' });
    find('emeka.nwosu@nhs.net');

    fireEvent.click(await screen.findByRole('button', { name: 'Export their data' }));

    expect(
      await screen.findByText('The records this covers have changed. Check them, then ask again.'),
    ).toBeDefined();
    expect(screen.getByText('Emeka N.')).toBeDefined();
    expect(sent.find((one) => one.line === EXPORT)?.body).toEqual({
      contact: 'emeka.nwosu@nhs.net',
      records: ['g1', 'g2', 'g3'],
    });
  });

  it('opens the erase question on Keep their data, and says when the erasure has run', async () => {
    signedIn();
    let erased = false;
    const covered = {
      ...COVERED,
      records: household('Dr Emeka Nwosu', [null, 'Chiamaka Nwosu', '  ']),
      events: 1,
    };
    answering({
      // As the API answers: Erasing… over the records it covers, then, once run, nothing matches what they wrote from.
      [FIND]: () => json(erased ? { ...covered, records: [], events: 0 } : covered),
      [ERASE]: () => {
        erased = true;
        return json({ ...covered, erasing: true, erasedAt: '2026-10-19T09:12:00+00:00' }, 202);
      },
    });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    open();
    await screen.findByRole('heading', { name: 'A guest’s request' });
    find('emeka.nwosu@nhs.net');

    fireEvent.click(await screen.findByRole('button', { name: 'Erase from every event…' }));
    const ask = await screen.findByRole('alertdialog');

    expect(within(ask).getByRole('heading').textContent).toBe(
      'Erase Dr Emeka Nwosu from every event?',
    );
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Keep their data'));
    fireEvent.click(within(ask).getByRole('button', { name: 'Erase from every event' }));

    expect(await screen.findByText('Erasing…')).toBeDefined();
    const data = within(screen.getByRole('region', { name: 'Their data' }));
    expect(data.getByText('Guest of Dr Emeka Nwosu')).toBeDefined();
    expect(data.getByText('Chiamaka Nwosu')).toBeDefined();
    expect(data.getByText('Guest of Dr Emeka Nwosu · 2')).toBeDefined();
    expect(data.getAllByText('Companion of Dr Emeka Nwosu')).toHaveLength(3);
    expect(data.queryByText('Erased guest')).toBeNull();
    await vi.advanceTimersByTimeAsync(4000);
    vi.useRealTimers();

    expect(
      await screen.findByText(/^Erased on .*Oct 19 at 10:12 GMT\+1\. Their reply, seat and place/),
    ).toBeDefined();
    expect(screen.queryByRole('heading', { name: 'Their data' })).toBeNull();
  });

  it('puts Find their records under the field where the two do not fit side by side (sc-209145)', () => {
    const sheet = stylesheet(import.meta.dirname, 'theirData.css');

    expect(cssRule('.dc-find', sheet)).toContain('flex-wrap: wrap;');
    expect(cssRule('.dc-find .desk-box', sheet)).toMatch(/flex: 1 1 17rem;\s+min-width: 0;/u);
  });

  it('is not a Member’s', async () => {
    signedIn(MEMBER);
    answering({});
    open();

    expect(screen.queryByRole('heading', { name: 'A guest’s request' })).toBeNull();
  });
});
