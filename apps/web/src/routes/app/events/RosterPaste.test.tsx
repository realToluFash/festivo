import { phoneOutOfLength } from '@soirely/domain';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type Session, __setSessionState } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { cssRule, mediaBlock, stylesheet } from '../../../test-styles.ts';
import { routes } from '../../index.tsx';
import { likeCoded } from './rosterPaste.ts';

vi.mock('@soirely/domain', async (original) => {
  const real = await original<typeof import('@soirely/domain')>();

  return { ...real, phoneOutOfLength: vi.fn(real.phoneOutOfLength) };
});
vi.mock('./rosterPaste.ts', async (original) => {
  const real = await original<typeof import('./rosterPaste.ts')>();

  return { ...real, likeCoded: vi.fn(real.likeCoded) };
});

const ROSTER = '/app/events/ev_1/staff/roster';
const STAFF = '/api/events/ev_1/staff';
const BATCH = `POST ${STAFF}/batch`;
const MATCHES = `POST ${STAFF}/member-matches`;

const EVENT = {
  id: 'ev_1',
  organisationId: 'org_1',
  organisationCountry: 'GB',
  name: 'Adaeze and Tunde',
  type: 'wedding',
  status: 'live',
  startsAt: '2030-11-14T16:00:00+00:00',
  endsAt: '2030-11-15T02:00:00+00:00',
  timeZone: 'Europe/London',
  dayCount: 1,
  currency: 'GBP',
  cover: null,
  venue: null,
  arrivalNote: null,
  hosts: [],
  madeLiveAt: null,
  pausedAt: null,
  phase: 'live',
  concludedAt: null,
  createdAt: '2026-10-21T09:00:00+00:00',
};

const STATIONS = { places: [], sections: [], floorLead: null, courses: [], walk: [] };
const JOBS = ['Waiter', 'Runner'].map((name) => ({ id: name, name, access: 'floor' }));
const shift = (id: string, job: string, from: number, needed: number) => ({
  id,
  job,
  startsAt: `2030-11-14T${from}:00:00+00:00`,
  endsAt: '2030-11-14T23:00:00+00:00',
  needed,
  people: [] as string[],
  cantMakeIt: [],
});
const person = (id: string, fullName: string, mobile: string | null = null) => ({
  id,
  fullName,
  mobile,
  email: null,
  job: null,
  station: null,
  stations: [],
  stationRemoved: null,
  leads: false,
  floorLead: false,
  shifts: [],
  link: mobile == null ? 'no_mobile' : 'none',
  linkBy: null,
  linkAt: null,
  linkText: null,
  linkVia: null,
  linkTextNotDeliveredAt: null,
  linkTextNotDeliveredReason: null,
  textsStopped: false,
  briefing: 'none',
  briefingCopy: null,
  contactsErased: false,
  notice: null,
  inApp: false,
});
const plan = (places = 15, staff = [person('st_k', 'Kunle Ajayi', '+447400900509')]) => ({
  staff,
  jobs: JOBS,
  shifts: [shift('early', 'Waiter', 17, places), shift('run', 'Runner', 18, 3)],
  stations: STATIONS,
  rules: null,
});

const NAMES = 'Ada Ben Cara Dayo Efe Femi Gloria Hassan Ini Jide Kemi Lola Musa Nneka Ope'.split(
  ' ',
);
const CREW = NAMES.map((name, at) => `${name} Obi +4474009005${21 + at}`).join('\n');

type Sent = { line: string; body: unknown; key: string | null };
type Answer = (body: unknown) => Response | Promise<Response>;

const answered = (type: string, body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { ETag: '"1"', 'Content-Type': type } });
const json = (body: unknown, status = 200) => answered('application/json', body, status);
const problem = (code: string, status: number, more: Record<string, unknown> = {}) =>
  answered(
    'application/problem+json',
    { type: `https://soirely.com/errors/${code}`, title: code, status, ...more },
    status,
  );

async function open(
  answers: Record<string, Answer> = {},
  { at = `${ROSTER}/paste`, permissions = OWNER_PERMISSIONS as readonly string[] } = {},
) {
  const sent: Sent[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    sent.push({ line, body, key: new Headers(init?.headers).get('Idempotency-Key') });
    const answer = answers[line];
    if (answer != null) return answer(body);
    if (line === 'GET /api/events/ev_1') return json({ event: { ...EVENT, permissions } });
    if (line === `GET ${STAFF}`) return json(plan());
    if (line === MATCHES)
      return json({ members: (body as { people: unknown[] }).people.map(() => null) });

    return json({});
  });
  const router = createMemoryRouter(routes, { initialEntries: [at] });
  render(<RouterProvider router={router} />);

  return { sent, router, posts: () => sent.filter((one) => one.line === BATCH) };
}

const ERASED = 'This event’s staff details were erased.';

async function addOnceErased() {
  let erased = false;
  const detail =
    'This event’s staff details were erased, so they can’t be added or changed. Nothing was saved.';
  const { router } = await open({
    [`GET ${STAFF}`]: () => json(erased ? { ...plan(15, []), erased: true } : plan()),
    [BATCH]: () => {
      erased = true;
      return problem('staffing_erased', 409, { title: ERASED, detail });
    },
  });
  await readList('Ada Obi +447400900521');
  const focused: (Element | null)[] = [];
  const watch = new MutationObserver(() => {
    if (screen.queryByRole('alert') != null) focused.push(document.activeElement);
  });
  watch.observe(document.body, { childList: true, subtree: true });
  press('Add 1 person');
  const alert = await screen.findByRole('alert');
  watch.disconnect();

  return { router, alert, focusedAsDrawn: focused[0] };
}

const button = (name: string | RegExp) => screen.queryByRole('button', { name });
const press = (name: string) => fireEvent.click(button(name) as HTMLElement);
const box = () => screen.getByLabelText('The crew list') as HTMLTextAreaElement;
const paste = (text: string) => fireEvent.change(box(), { target: { value: text } });
const title = () => screen.getByRole('heading', { level: 1 }).textContent;
const group = (name: string) => within(screen.getByRole('group', { name }));
const everyones = (what: RegExp) =>
  within(screen.getByRole('region', { name: 'Job and shift for everyone' })).getByLabelText(what);
const live = () =>
  screen
    .getAllByRole('status')
    .filter((one) => one.classList.contains('visually-hidden'))
    .map((one) => one.textContent);

async function readList(text: string) {
  await screen.findByLabelText('The crew list');
  paste(text);
  press('Read the list');
}

function allWaiters() {
  fireEvent.change(everyones(/^Job/), { target: { value: 'Waiter' } });
  fireEvent.change(everyones(/^Shift/), { target: { value: 'early' } });
}

beforeEach(() => {
  const organisation = membership({
    id: 'org_1',
    name: 'Ìrè Events',
    permissions: [...OWNER_PERMISSIONS],
  });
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
    organisation,
    organisations: [organisation],
    organisationCountry: 'GB',
    timezone: null,
    waitingFor: null,
  };
  __setSessionState({ status: 'signedIn', session });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the way in to Paste a list (sc-209812)', () => {
  it.each([
    ['a populated', plan()],
    ['an empty', plan(15, [])],
  ])('is beside Add a person on %s roster, and opens its own page', async (_, staff) => {
    const { router } = await open({ [`GET ${STAFF}`]: () => json(staff) }, { at: ROSTER });
    expect(await screen.findByRole('button', { name: 'Add a person' })).toBeTruthy();
    press('Paste a list');
    await screen.findByLabelText('The crew list');
    expect(router.state.location.pathname).toBe(`${ROSTER}/paste`);
    expect(screen.getByText('Only add and invite staff aged 18 or older.')).toBeTruthy();
  });

  it('is not there for someone who may only read the staff, by button or by address', async () => {
    const permissions = OWNER_PERMISSIONS.filter((one) => one !== 'staff.manage');
    const { router, sent } = await open({}, { at: ROSTER, permissions });
    await screen.findByText('Kunle Ajayi');
    expect(button('Paste a list')).toBeNull();

    sent.length = 0;
    await act(() => router.navigate(`${ROSTER}/paste`));
    expect(screen.queryByLabelText('The crew list')).toBeNull();
    expect(sent.some((one) => one.line === `GET ${STAFF}`)).toBe(false);
  });

  it('says when the roster could not be read, and reads it on Try again', async () => {
    let up = false;
    await open({ [`GET ${STAFF}`]: () => (up ? json(plan()) : problem('server_error', 500)) });
    const again = await screen.findByRole('button', { name: 'Try again' }, { timeout: 5000 });
    expect(title()).toBe('Paste a list');
    up = true;
    fireEvent.click(again);
    expect(title()).toBe('Paste a list');
    expect(document.querySelector('[aria-busy="true"]')).toBeTruthy();
    await screen.findByLabelText('The crew list');
    expect(document.activeElement).toBe(box());
  });
});

describe('the paste box', () => {
  it('refuses a list of spaces, and one of 230 lines, with the text and focus kept', async () => {
    await open();
    await readList('  \n ');
    expect(screen.getByRole('alert').textContent).toContain('Nothing to read.');
    expect(document.activeElement).toBe(box());

    const long = Array.from({ length: 230 }, (_, at) => `Person ${at}`).join('\n');
    paste(long);
    press('Read the list');
    expect(screen.getByRole('alert').textContent).toBe(
      'That list has 230 lines. Paste up to 200 at a time.',
    );
    expect(document.activeElement).toBe(box());
    expect(box().value).toBe(long);
  });

  it('Back keeps the text and the corrections, and changed text starts again', async () => {
    await open();
    const list = 'Ada Obi +447400900521\n+447400900522';
    await readList(list);
    expect(document.activeElement?.id).toBe('rp-title');
    expect(live()).toContain('2 rows read. 1 row needs a look.');
    fireEvent.change(group('No name yet').getByLabelText('Name'), { target: { value: 'Ben' } });
    press('Back');
    expect(box().value).toBe(list);
    press('Read the list');
    expect(screen.getByRole('group', { name: 'Ben' })).toBeTruthy();
    press('Back');
    paste(`${list}\nChioma`);
    press('Read the list');
    expect(screen.queryByRole('group', { name: 'Ben' })).toBeNull();
  });

  it('Cancel goes back to the roster with nobody added, focus on Paste a list', async () => {
    const { posts } = await open();
    await screen.findByLabelText('The crew list');
    paste(CREW);
    press('Cancel');
    await screen.findByText('Kunle Ajayi');
    expect(document.activeElement).toBe(button('Paste a list'));
    expect(screen.queryByText(/added to the roster/)).toBeNull();
    expect(posts()).toEqual([]);
  });
});

describe('the rows', () => {
  it.each([
    ['local', false],
    ['coded', true],
  ])('checks only the edited row’s %s number again, and counts the rows once', async (_, add) => {
    await open();
    await readList(
      Array.from({ length: 20 }, (_, at) => `Person ${at} 07400 9005${10 + at}`).join('\n'),
    );
    if (add) {
      press('Add +44: Person 0');
      press('Add +44 to 19 more rows');
    }
    const name = group('Person 7').getByLabelText('Name');
    vi.mocked(phoneOutOfLength).mockClear();
    vi.mocked(likeCoded).mockClear();
    fireEvent.change(name, { target: { value: 'Ada' } });

    expect(screen.getByRole('group', { name: 'Ada' })).toBeTruthy();
    expect(vi.mocked(phoneOutOfLength).mock.calls.length).toBeLessThan(5);
    expect(vi.mocked(likeCoded)).toHaveBeenCalledTimes(1);
  });

  it('refuses Add while a row needs a look, focus on it, and sends nothing', async () => {
    const { posts } = await open();
    await readList('Ada Obi +447400900521\nBen Carter 07400 900522\nCara Diaz 07400 900523');
    press('Add 3 people');
    expect(screen.getByRole('alert').textContent).toBe(
      'Nobody was added. 2 rows need a look first.',
    );
    expect(document.activeElement?.id).toBe('rp-2-noCode');
    expect(posts()).toEqual([]);

    press('Add +44: Ben Carter');
    expect(live()).toContain('1 row needs a look.');
    press('Add +44 to 1 more row');
    expect(title()).toBe('3 people to add');
  });

  it('names two numbers as the design does, and a row takes its own job and shift', async () => {
    await open();
    await readList('Ada Obi +447400900521 / +447400900522\nBen Carter +447400900523');
    expect(screen.getByRole('heading', { name: 'Two numbers' })).toBeTruthy();
    allWaiters();
    press('Edit: Ben Carter');
    const job = screen.getByLabelText('Job, Ben Carter') as HTMLSelectElement;
    expect(job.selectedOptions[0]?.textContent).toBe('As everyone: Waiter');
    fireEvent.change(job, { target: { value: 'Runner' } });
    expect(
      group('Ben Carter').getByText(/which belongs to Waiter\. Current job: Runner\./),
    ).toBeTruthy();
    press('Confirm no shift: Ben Carter');
    press('Done: Ben Carter');
    expect(group('Ben Carter').getByText('Set on this row')).toBeTruthy();
  });

  it('removes a row and undoes it; with none left there is no Add', async () => {
    await open();
    await readList('Ada Obi +447400900521');
    press('Remove: Ada Obi');
    expect(title()).toBe('Nothing to add');
    expect(button(/^Add \d/)).toBeNull();
    press('Undo: Ada Obi');
    expect(title()).toBe('1 person to add');
  });

  it('looks each settled contact up once, and names the member it belongs to', async () => {
    const { sent } = await open({ [MATCHES]: () => json({ members: ['Ada Nwosu', null] }) });
    await readList('Ada Obi +447400900521\nBen ben@ire.events\nCara 07400 900523');
    expect(await screen.findByText(/^Ada Nwosu is a member of Ìrè Events\./)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Ada Obi' })).toBeTruthy();
    allWaiters();
    await act(() => new Promise((resolve) => window.setTimeout(resolve, 600)));
    expect(sent.filter((one) => one.line === MATCHES).map((one) => one.body)).toEqual([
      {
        people: [
          { mobile: '+447400900521', email: null },
          { mobile: null, email: 'ben@ire.events' },
        ],
      },
    ]);
  });
});

describe('Add', () => {
  it('sends the crew once however often it is pressed, says how many, and returns', async () => {
    let answer: (response: Response) => void = () => undefined;
    const { posts, router } = await open({
      [BATCH]: () => new Promise<Response>((resolve) => (answer = resolve)),
    });
    await readList(CREW);
    allWaiters();
    press('Add 15 people');
    press('Adding…');
    expect(live()).toContain('Adding…');
    await vi.waitFor(() => expect(posts()).toHaveLength(1));
    press('Adding…');
    expect(posts()[0]?.key).toBeTruthy();
    const { people } = posts()[0]?.body as { people: Record<string, unknown>[] };
    expect(people).toHaveLength(15);
    expect(people[0]).toMatchObject({ fullName: 'Ada Obi', job: 'Waiter', shift: 'early' });

    await act(async () => answer(json({ added: 15 }, 201)));
    await screen.findByText('Kunle Ajayi');
    await vi.waitFor(() => expect(live()).toContain('15 people added to the roster.'));
    expect(posts()).toHaveLength(1);
    expect(document.activeElement).toBe(button('Paste a list'));
    expect(router.state.location.state).toBeNull();
  });

  it('keeps the review and asks again when places were filled and a number joined', async () => {
    const now = plan(10, [person('st_a', 'Ada Nwankwo', '+447400900521')]);
    const { posts } = await open({
      [BATCH]: () => problem('staff_batch_changed', 409, { rows: [], places: [], roster: now }),
    });
    await readList(CREW);
    allWaiters();
    press('Add 15 people');
    const told = within(await screen.findByRole('alert'));
    expect(told.getByText('Nobody was added')).toBeTruthy();
    expect(told.getAllByRole('listitem').map((one) => one.textContent)).toEqual([
      'Waiter, 17:00 to 23:00 now has 10 open places, and 15 people are set for it.',
      '+44 7400 900521, on row 1, is now on the roster.',
    ]);
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('rp-all-shift'));
    expect(button('Add anyway: Ada Obi')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Ope Obi' })).toBeTruthy();
    expect(posts()).toHaveLength(1);
  });

  it('keeps the key for a press that got no answer, and takes a new one once the list changes', async () => {
    const { posts } = await open({ [BATCH]: () => problem('server_error', 503) });
    await readList('Ada Obi +447400900521\nBen Carter +447400900522');
    press('Add 2 people');
    expect((await screen.findByRole('alert')).textContent).toContain('Press Add again');
    expect(document.activeElement?.id).toBe('rp-add');
    await act(async () => press('Add 2 people'));
    await vi.waitFor(() => expect(button('Add 2 people')).toBeTruthy());
    press('Remove: Ben Carter');
    await act(async () => press('Add 1 person'));

    const keys = posts().map((one) => one.key);
    expect(keys).toHaveLength(3);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it('puts what the API refuses beside its field', async () => {
    await open({
      [BATCH]: () =>
        problem('validation_failed', 422, {
          violations: [{ propertyPath: 'people.0.mobile', message: 'Enter a valid number.' }],
        }),
    });
    await readList('Ada Obi +447400900521\nBen Carter +447400900522');
    press('Remove: Ada Obi');
    press('Add 1 person');
    const field = await screen.findByText('Enter a valid number.');
    expect(field.closest('[role="group"]')).toBe(screen.getByRole('group', { name: 'Ben Carter' }));
    expect(document.activeElement?.id).toBe('rp-2-mobile');
  });

  it('keeps the review when staff may no longer be managed, focus on Add', async () => {
    const refusal = 'Your role does not include the permission this needs.';
    const detail = 'This needs the staff.manage permission.';
    await open({ [BATCH]: () => problem('permission_required', 403, { title: refusal, detail }) });
    await readList('Ada Obi +447400900521');
    press('Add 1 person');
    expect((await screen.findByRole('alert')).textContent).toBe(`Nobody was added${refusal}`);
    expect(document.activeElement).toBe(button('Add 1 person'));
    expect(screen.getByRole('group', { name: 'Ada Obi' })).toBeTruthy();
  });

  it('empties the page when the staff details were erased, and Close opens the erased roster', async () => {
    const { router, alert, focusedAsDrawn } = await addOnceErased();
    expect(alert.textContent).toBe(`Nobody was added${ERASED}`);
    expect(focusedAsDrawn).toBe(alert);
    expect(document.activeElement).toBe(alert);
    expect(title()).toBe('Paste a list');
    expect(document.body.textContent).not.toMatch(/Ada Obi|7400/);
    expect(screen.queryByRole('list', { name: 'Steps' })).toBeNull();
    expect(button('Back')).toBeNull();

    press('Close');
    const heading = await screen.findByRole('heading', { name: 'Staff details were erased' });
    await vi.waitFor(() => expect(document.activeElement).toBe(heading));
    expect(router.state.location.pathname).toBe(ROSTER);
    expect(router.state.location.state).toBeNull();
  });

  it('leads the Roster crumb to the erased roster too', async () => {
    const { router } = await addOnceErased();
    const crumbs = within(screen.getByRole('navigation', { name: 'Breadcrumb' }));
    fireEvent.click(crumbs.getByRole('link', { name: 'Roster' }));
    expect(await screen.findByRole('heading', { name: 'Staff details were erased' })).toBeTruthy();
    expect(router.state.location.pathname).toBe(ROSTER);
  });
});

describe('the review where the page is short or narrow (sc-209812)', () => {
  const PASTE_CSS = stylesheet(import.meta.dirname, 'rosterPaste.css');
  const NARROW = mediaBlock('(width <= 40rem)', PASTE_CSS);

  it('keeps a focused control clear of the dock in the card that scrolls', () => {
    expect(cssRule('.shell-content:has(.rp)', PASTE_CSS)).toContain(
      'scroll-padding-block: 24px 160px;',
    );
    expect(cssRule('.rp', PASTE_CSS)).toBe('');
  });

  it('puts Done and Remove under a name before a word of it breaks', () => {
    const name = cssRule('.rp-row .gi-row-head > .gi-row-name', PASTE_CSS);
    expect(name).toContain('flex-basis: min-content;');
    expect(name).toContain('overflow-wrap: break-word;');
  });

  it('lets a job or shift take the lines its words need', () => {
    const select = cssRule('.rp .desk-box.sn-select', PASTE_CSS);
    expect(select).toContain('height: auto;');
    expect(select).toContain('min-height: var(--sizeHit);');
  });

  it('has the demo’s 16 px at each side of a narrow page', () => {
    expect(cssRule('.shell-content:has(.rp)', NARROW)).toContain('--shellInline: var(--spaceSm);');
    expect(cssRule('.gi.rp.desk-page', NARROW)).toContain('padding-inline: var(--spaceSm);');
  });
});
