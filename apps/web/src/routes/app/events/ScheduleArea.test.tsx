import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Account } from '@soirely/api-client';
import { connection, serverClock } from '@soirely/domain';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { followAccount } from '../../../accountLanguage.ts';
import { __setConfig, config } from '../../../config.ts';
import { setLanguage } from '../../../i18n/index.ts';
import { __setSessionState, type Session } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';
import { STYLES, cssRule, mediaBlock, stylesheet } from '../../../test-styles.ts';

const SCHEDULE_CSS = stylesheet(import.meta.dirname, 'schedule.css');

const IRE = membership({ id: 'org_1', name: 'Ìrè Events' });

const EVENT = {
  id: 'ev_1',
  organisationId: 'org_1',
  name: 'Adaeze and Tunde',
  type: 'wedding',
  status: 'live',
  startsAt: '2030-11-15T18:00:00+00:00',
  endsAt: '2030-11-16T15:00:00+00:00',
  timeZone: 'Europe/London',
  dayCount: 2,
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

const ACCOUNT: Account = {
  id: 'acc_folake',
  name: 'Folake Adeyemi',
  businessName: null,
  countryCode: null,
  organisationCountry: null,
  locale: null,
  timezone: null,
  verified: true,
  complete: true,
  needsOrganisation: false,
  hasPassword: true,
  twoFactorSetupPrompt: false,
  colourScheme: null,
  waitingFor: null,
  providers: [],
  emailAddresses: [],
  phoneNumbers: [],
  outsideEvents: [],
  signedOutAt: null,
};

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

function problem(code: string, status: number, more: Record<string, unknown> = {}): Response {
  return new Response(
    JSON.stringify({ type: `https://soirely.com/errors/${code}`, title: code, status, ...more }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

type Answer = (body: unknown, init?: RequestInit) => Response | Promise<Response>;

/** An item exactly as the API's contract writes one (sc-3893). */
function item(
  id: string,
  title: string,
  startsAt: string,
  day: string,
  more: Record<string, unknown> = {},
) {
  return {
    id,
    title,
    startsAt,
    startedAt: null,
    endedAt: null,
    skipped: false,
    day,
    lengthMinutes: null,
    place: null,
    ownerName: null,
    ownerRole: null,
    note: null,
    fixedTime: false,
    showToGuests: false,
    version: 1,
    ...more,
  };
}

function schedule(items: unknown[], more: Record<string, unknown> = {}) {
  return {
    timeZone: 'Europe/London',
    earliest: '2030-11-15T06:00:00+00:00',
    latest: '2030-11-16T15:00:00+00:00',
    itemsMaximum: 200,
    items,
    ...more,
  };
}

const DRINKS = item('it_drinks', 'Welcome drinks', '2030-11-15T18:00:00+00:00', '2030-11-15', {
  lengthMinutes: 120,
  ownerName: 'Ebele Nwosu',
  ownerRole: 'Venue',
  showToGuests: true,
});
const PHOTOS = item('it_photos', 'Photos', '2030-11-15T19:00:00+00:00', '2030-11-15', {
  lengthMinutes: 60,
  place: 'Garden',
});
const LATE = item('it_late', 'Late food', '2030-11-16T00:30:00+00:00', '2030-11-15', {
  lengthMinutes: 30,
});
const BRUNCH = item('it_brunch', 'Brunch', '2030-11-16T11:00:00+00:00', '2030-11-16');

async function onSchedule(
  answers: Record<string, Answer>,
  permissions: string[] = OWNER_PERMISSIONS,
  search = '',
): Promise<{ line: string; body: unknown; ifMatch: string | null }[]> {
  const sent: { line: string; body: unknown; ifMatch: string | null }[] = [];
  signedIn();

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    const ifMatch = new Headers(init?.headers).get('If-Match');
    sent.push({ line, body, ifMatch });

    const answer = answers[line];
    if (answer != null) return answer(body, init);
    if (line === 'GET /api/events/ev_1') return json({ event: { ...EVENT, permissions } });

    return json({});
  });
  render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: [`/app/events/ev_1/schedule${search}`],
      })}
    />,
  );

  return sent;
}

/** Reads focus in the commit that shows the words: a wait would hide focus that arrives later. */
function focusWhenSaid(words: string): Promise<Element | null> {
  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      if (document.querySelector('.ss-said')?.textContent !== words) return;
      observer.disconnect();
      resolve(document.activeElement);
    });

    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  });
}

function heldAnswer() {
  let release: (answer: Response) => void = () => {};
  const answer = new Promise<Response>((resolve) => {
    release = resolve;
  });

  return { answer, release: (response: Response) => release(response) };
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-28T12:00:00Z'));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('The event’s Schedule (sc-3893)', () => {
  it('ends its crumb row with the one bell at a desk (sc-39509)', async () => {
    await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS]) }),
    });

    await screen.findByRole('heading', { level: 1, name: /^Schedule · / });
    const bell = await screen.findByRole('button', { name: /^Notifications/ });
    expect(bell.closest('.ev-crumb-row')).not.toBeNull();
    expect(screen.getAllByRole('button', { name: /^Notifications/ })).toHaveLength(1);
  });

  it('answers a member without the schedule permission as a page that does not exist, under the crumb row and its one bell (sc-39509)', async () => {
    await onSchedule({}, ['events.read']);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'This page does not exist' }),
    ).toBeDefined();
    const bell = await screen.findByRole('button', { name: /^Notifications/ });
    expect(bell.closest('.ev-crumb-row')).not.toBeNull();
    expect(screen.getAllByRole('button', { name: /^Notifications/ })).toHaveLength(1);
  });

  it('shows a tab per event day and a table per place, sorted by start, with an item after midnight on the day before', async () => {
    await onSchedule({
      'GET /api/events/ev_1/schedule': () =>
        json({ schedule: schedule([LATE, PHOTOS, DRINKS, BRUNCH]) }),
    });

    const heading = await screen.findByRole('heading', { level: 1, name: /^Schedule · / });
    expect(heading).toBeDefined();
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(2);
    expect(tabs[0]?.textContent).toContain('3 items');
    expect(tabs[1]?.textContent).toContain('1 item');

    const main = screen.getByRole('table', { name: 'Main' });
    const rows = within(main).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Welcome drinks'),
      expect.stringContaining('Late food'),
    ]);
    expect(rows[1]?.textContent).toMatch(/00:30/);
    expect(
      within(main)
        .getAllByRole('columnheader')
        .map((one) => one.textContent),
    ).toEqual(['Move', 'Starts', 'Lasts', 'Item', 'Owner']);
    expect(screen.getByRole('table', { name: 'Garden' })).toBeDefined();
    expect(main.textContent).toContain('18:00');
    expect(main.textContent).toContain('120 min');
    expect(main.textContent).toContain('Shown to guests');
  });

  it('keeps items that start together in the order the API lists them, not by title (sc-3894)', async () => {
    const toast = item('it_toast', 'Toast', '2030-11-15T18:00:00+00:00', '2030-11-15');
    const bouquet = item('it_bouquet', 'Bouquet', '2030-11-15T18:00:00+00:00', '2030-11-15');
    await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([toast, bouquet]) }),
    });

    const main = await screen.findByRole('table', { name: 'Main' });
    const rows = within(main).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Toast'),
      expect.stringContaining('Bouquet'),
    ]);
  });

  it('keeps each word of an owner whole, wrapping at its spaces only, on the column and the line under the title (sc-63743)', async () => {
    const SEATED = item('it_seated', 'Guests seated', '2030-11-15T20:00:00+00:00', '2030-11-15', {
      ownerName: 'Chief Mrs Folasade Okonkwo-Williams',
      ownerRole: 'Aunt',
    });
    await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([SEATED]) }),
    });

    const main = await screen.findByRole('table', { name: 'Main' });
    expect(main.closest('.ro-fit')).not.toBeNull();
    const owner = main.querySelector('.ro-owner-name') as HTMLElement;
    expect(owner.textContent).toBe('Chief Mrs Folasade Okonkwo-Williams');
    expect([...owner.querySelectorAll('.ro-word')].map((one) => one.textContent)).toEqual([
      'Chief',
      'Mrs',
      'Folasade',
      'Okonkwo-Williams',
    ]);
    const under = main.querySelector('.ro-under') as HTMLElement;
    expect(under.querySelectorAll('.ro-word').length).toBeGreaterThan(1);
    expect([...under.querySelectorAll('.ro-word')].map((one) => one.textContent)).toContain(
      'Okonkwo-Williams',
    );

    expect(cssRule('.ro-owner-name', SCHEDULE_CSS)).not.toContain('overflow-wrap');
    const word = cssRule('.ro-word', SCHEDULE_CSS);
    expect(word).toContain('display: inline-block;');
    expect(word).toContain('max-width: var(--roWordCap);');
    expect(word).toContain('overflow-wrap: anywhere;');
    expect(cssRule('.ro-fit', SCHEDULE_CSS)).toContain(
      '--roWordCap: calc(100cqw - 136px - 2 * var(--spaceMd) - 5.5rem);',
    );
    expect(
      cssRule('.ro-fit', SCHEDULE_CSS.slice(SCHEDULE_CSS.indexOf('(width <= 720px)'))),
    ).toContain('--roWordCap: calc(100cqw - 72px - var(--spaceMd));');
  });

  it("holds a long course pill inside the Item column, so the page doesn't scroll sideways at 320 px (sc-3898)", () => {
    expect(cssRule('.ro-course', SCHEDULE_CSS)).toContain(
      'max-width: min(18rem, var(--roWordCap, 100%));',
    );
  });

  it("sits inside the desk's button and field resets, and gives the narrow page no inset beyond the shell's gutter", async () => {
    await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS, BRUNCH]) }),
    });

    const tab = (await screen.findAllByRole('tab'))[0] as HTMLElement;
    expect(tab.closest('.desk.ev')).not.toBeNull();
    expect(
      cssRule('.ro.desk-page', SCHEDULE_CSS.slice(SCHEDULE_CSS.indexOf('(width <= 40rem)'))),
    ).toContain('padding: var(--spaceLg) 0 var(--space3xl);');
  });

  it("starts where the event's other pages do at a desk, the card's padding its only one", async () => {
    await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS, BRUNCH]) }),
    });

    const tab = (await screen.findAllByRole('tab'))[0] as HTMLElement;
    expect(tab.closest('.shell-content .ev-page.desk-page')).not.toBeNull();
    expect(
      cssRule('.shell-content.is-card .desk-page', STYLES.slice(STYLES.indexOf('(width > 40rem)'))),
    ).toContain('padding: 0;');
  });

  it('keeps a day tab’s words whole, wrapping the tabs to another row rather than breaking them (sc-64803)', () => {
    const days = cssRule('.ro .ro-days', SCHEDULE_CSS);
    expect(days).toContain('flex-wrap: wrap;');
    expect(days).toContain('max-width: 100%;');
    expect(days).toContain('border-radius: calc(var(--sizeHit) / 2 + var(--spaceHair));');
    const tab = cssRule('.ro .ro-day', SCHEDULE_CSS);
    expect(tab).toContain('flex: 1 0 auto;');
    expect(tab).toContain('overflow-wrap: normal;');
    expect(tab).toContain('border-radius: calc(var(--sizeHit) / 2);');
    expect(cssRule('.ro-day > span', SCHEDULE_CSS)).toContain('overflow-wrap: normal;');
    const narrow = SCHEDULE_CSS.slice(SCHEDULE_CSS.indexOf('(width <= 720px)'));
    expect(cssRule('.ro .ro-days', narrow)).toContain(
      'border-radius: calc(var(--roDayStack) / 2 + var(--spaceHair));',
    );
    const stacked = cssRule('.ro .ro-day', narrow);
    expect(stacked).toContain('min-height: var(--roDayStack);');
    expect(stacked).toContain('border-radius: calc(var(--roDayStack) / 2);');
  });

  it('moves between days with the arrow keys', async () => {
    await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS, BRUNCH]) }),
    });
    const first = (await screen.findAllByRole('tab'))[0] as HTMLElement;
    fireEvent.keyDown(first, { key: 'ArrowRight' });

    await waitFor(() =>
      expect(screen.getAllByRole('tab')[1]?.getAttribute('aria-selected')).toBe('true'),
    );
    expect(screen.getByRole('table', { name: 'Main' }).textContent).toContain('Brunch');
  });

  it('says nothing is scheduled yet, with Add item', async () => {
    await onSchedule({ 'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([]) }) });

    expect(await screen.findByRole('heading', { name: 'Nothing scheduled yet' })).toBeDefined();
    expect(screen.getAllByRole('button', { name: 'Add item' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: 'Run view' })).toBeNull();
  });

  it('opens the run view from its header once it holds an item, for a reader too (sc-1404)', async () => {
    await onSchedule(
      { 'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS]) }) },
      OWNER_PERMISSIONS.filter((one) => one !== 'run_of_show.manage'),
    );

    const run = await screen.findByRole('link', { name: 'Run view' });
    expect(run.getAttribute('href')).toBe('/app/events/ev_1/run');
  });

  it('is read-only without run_of_show.manage', async () => {
    await onSchedule(
      { 'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS]) }) },
      OWNER_PERMISSIONS.filter((one) => one !== 'run_of_show.manage'),
    );

    expect(
      await screen.findByText(
        'You can see this schedule. Ask whoever runs the event to change it.',
      ),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Add item' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Welcome drinks' })).toBeNull();
    expect(screen.getByText('Welcome drinks')).toBeDefined();
  });

  it('is not found without run_of_show.read', async () => {
    const sent = await onSchedule(
      {},
      OWNER_PERMISSIONS.filter((one) => !one.startsWith('run_of_show.')),
    );

    await waitFor(() =>
      expect(sent.some(({ line }) => line === 'GET /api/events/ev_1')).toBe(true),
    );
    await waitFor(() => expect(screen.queryByRole('heading', { name: /^Schedule/ })).toBeNull());
    expect(sent.some(({ line }) => line === 'GET /api/events/ev_1/schedule')).toBe(false);
  });

  it('refuses a blank form beside each field, focus on the first, and sends nothing', async () => {
    const sent = await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS]) }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Add item' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save item' }));

    await waitFor(() => expect(document.activeElement?.id).toBe('ro-title'));
    expect(screen.getByText('Enter a title.')).toBeDefined();
    expect(screen.getByText('Choose the date and time it starts.')).toBeDefined();
    expect(sent.filter(({ line }) => line.startsWith('POST'))).toEqual([]);
  });

  it('refuses a start outside the window and a length over 720', async () => {
    const sent = await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS]) }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Add item' }));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Fireworks' } });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2030-11-16' } });
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '22:00' } });
    fireEvent.change(screen.getByLabelText(/Lasts, in minutes/), { target: { value: '800' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save item' }));

    await waitFor(() => expect(document.activeElement?.id).toBe('ro-date'));
    expect(document.getElementById('ro-starts-error')?.textContent).toMatch(
      /^Choose a time between .* and .*\.$/,
    );
    expect(
      screen.getByText('Enter a length from 0 to 720 minutes, or leave it empty.'),
    ).toBeDefined();
    expect(sent.filter(({ line }) => line.startsWith('POST'))).toEqual([]);
  });

  it('counts a title’s letters as a reader sees them, and quotes them (sc-54292)', async () => {
    const sent = await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS]) }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Add item' }));
    const title = screen.getByLabelText('Title');

    fireEvent.change(title, { target: { value: 'e\u0323\u0300'.repeat(120) } });
    expect(screen.getByText('120 of 120')).toBeDefined();
    fireEvent.change(title, { target: { value: '👨‍👩‍👧 🇳🇬' } });
    expect(screen.getByText('3 of 120')).toBeDefined();

    fireEvent.change(title, { target: { value: 'e\u0323\u0300'.repeat(121) } });
    fireEvent.click(screen.getByRole('button', { name: 'Save item' }));
    expect(
      await screen.findByText('That title is 121 characters. Use 120 or fewer.'),
    ).toBeDefined();
    expect(sent.filter(({ line }) => line.startsWith('POST'))).toEqual([]);
  });

  it('adds an item as the contract asks, and shows it', async () => {
    const added = item('it_new', 'Fireworks', '2030-11-15T23:00:00+00:00', '2030-11-15', {
      place: 'Garden',
      lengthMinutes: 15,
    });
    const sent = await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS, PHOTOS]) }),
      'POST /api/events/ev_1/schedule/items': () =>
        json({ schedule: schedule([DRINKS, PHOTOS, added]), itemId: 'it_new' }, 201),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Add item' }));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: ' Fireworks ' } });
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '23:00' } });
    fireEvent.change(screen.getByLabelText(/Lasts, in minutes/), { target: { value: '15' } });
    fireEvent.change(screen.getByRole('textbox', { name: /^Place/ }), {
      target: { value: 'garden' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save item' }));

    expect(await screen.findByText('Fireworks added.')).toBeDefined();
    expect(sent.find(({ line }) => line === 'POST /api/events/ev_1/schedule/items')?.body).toEqual({
      title: 'Fireworks',
      startsAt: '2030-11-15T23:00',
      lengthMinutes: 15,
      place: 'Garden',
      ownerName: null,
      ownerRole: null,
      note: null,
      fixedTime: false,
      showToGuests: false,
      courseId: null,
    });
    expect(screen.getByRole('table', { name: 'Garden' }).textContent).toContain('Fireworks');
  });

  it('shows the API’s refusal beside its field', async () => {
    await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([]) }),
      'POST /api/events/ev_1/schedule/items': () =>
        problem('validation_failed', 422, {
          violations: [
            { propertyPath: 'startsAt', message: 'Choose a time between A and B.', code: 'x' },
          ],
        }),
    });
    fireEvent.click((await screen.findAllByRole('button', { name: 'Add item' }))[0] as HTMLElement);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Toast' } });
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '20:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save item' }));

    expect(await screen.findByText('Choose a time between A and B.')).toBeDefined();
    await waitFor(() => expect(document.activeElement?.id).toBe('ro-date'));
  });

  it('refuses a 201st item before sending', async () => {
    const sent = await onSchedule({
      'GET /api/events/ev_1/schedule': () =>
        json({ schedule: schedule([DRINKS, PHOTOS], { itemsMaximum: 2 }) }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Add item' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save item' }));

    await waitFor(() => expect(document.activeElement?.id).toBe('ro-limit'));
    expect(document.getElementById('ro-limit')?.textContent).toContain(
      'Delete one to add another. Nothing was saved.',
    );
    expect(sent.filter(({ line }) => line.startsWith('POST'))).toEqual([]);
  });

  it('saves with the version as If-Match, and on a 412 shows theirs beside yours', async () => {
    const theirs = { ...DRINKS, title: 'Drinks on the lawn', version: 2 };
    let puts = 0;
    const sent = await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS]) }),
      'PUT /api/events/ev_1/schedule/items/it_drinks': () => {
        puts += 1;
        return puts === 1
          ? problem('precondition_failed', 412, { current: theirs, changedBy: 'Kemi' })
          : json({
              schedule: schedule([{ ...DRINKS, title: 'Cocktails', version: 3 }]),
              itemId: 'it_drinks',
            });
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome drinks' }));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Cocktails' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save item' }));

    const notice = await screen.findByRole('alert');
    await waitFor(() => expect(document.activeElement?.id).toBe('ro-conflict'));
    const diff = within(notice).getByRole('table');
    expect(within(diff).getAllByRole('row')[1]?.textContent).toBe(
      'TitleDrinks on the lawnCocktails',
    );
    expect(sent.find(({ line }) => line.startsWith('PUT'))?.ifMatch).toBe('"1"');

    fireEvent.click(within(notice).getByRole('button', { name: 'Keep mine' }));
    expect(await screen.findByText('Cocktails saved.')).toBeDefined();
    expect(sent.filter(({ line }) => line.startsWith('PUT')).at(-1)?.ifMatch).toBe('"2"');
  });

  it('Use theirs refills the form', async () => {
    const theirs = { ...DRINKS, title: 'Drinks on the lawn', version: 2 };
    await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS]) }),
      'PUT /api/events/ev_1/schedule/items/it_drinks': () =>
        problem('precondition_failed', 412, { current: theirs, changedBy: null }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome drinks' }));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Cocktails' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save item' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Use theirs' }));

    await waitFor(() =>
      expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Drinks on the lawn'),
    );
    expect(screen.queryByRole('button', { name: 'Use theirs' })).toBeNull();
  });

  it('asks before deleting, deletes, and Undo adds it back', async () => {
    const back = { ...DRINKS, id: 'it_back' };
    const sent = await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS, PHOTOS]) }),
      'DELETE /api/events/ev_1/schedule/items/it_drinks': () =>
        json({ schedule: schedule([PHOTOS]) }),
      'POST /api/events/ev_1/schedule/items': () =>
        json({ schedule: schedule([back, PHOTOS]), itemId: 'it_back' }, 201),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome drinks' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete item…' }));
    expect(screen.getByText('Delete Welcome drinks?')).toBeDefined();
    await waitFor(() => expect(document.activeElement?.id).toBe('ro-keep'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete item' }));

    expect(await screen.findByText('Welcome drinks deleted.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Welcome drinks' })).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    });
    expect(await screen.findByText('Welcome drinks is back.')).toBeDefined();
    expect(sent.filter(({ line }) => line.startsWith('POST')).at(-1)?.body).toEqual({
      title: 'Welcome drinks',
      startsAt: '2030-11-15T18:00',
      lengthMinutes: 120,
      place: null,
      ownerName: 'Ebele Nwosu',
      ownerRole: 'Venue',
      note: null,
      fixedTime: false,
      showToGuests: true,
      amongTies: 0,
    });
  });

  it('Undo after a delete puts the item back in its place among items that start with it', async () => {
    const DINNER = { ...DRINKS, id: 'it_dinner', title: 'Dinner', place: null };
    const ARRIVALS = { ...DRINKS, id: 'it_arrivals', title: 'Arrivals', place: null };
    const sent = await onSchedule({
      'GET /api/events/ev_1/schedule': () =>
        json({ schedule: schedule([ARRIVALS, DRINKS, DINNER]) }),
      'DELETE /api/events/ev_1/schedule/items/it_drinks': () =>
        json({ schedule: schedule([ARRIVALS, DINNER]) }),
      'POST /api/events/ev_1/schedule/items': () =>
        json({ schedule: schedule([ARRIVALS, DRINKS, DINNER]), itemId: 'it_drinks' }, 201),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome drinks' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete item…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete item' }));
    expect(await screen.findByText('Welcome drinks deleted.')).toBeDefined();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    });
    expect(await screen.findByText('Welcome drinks is back.')).toBeDefined();
    expect(sent.filter(({ line }) => line.startsWith('POST')).at(-1)?.body).toMatchObject({
      title: 'Welcome drinks',
      amongTies: 1,
    });
  });

  it('on a 404, offers Add it again in place of Delete item…, and Add it again adds the form', async () => {
    const again = { ...DRINKS, id: 'it_again', title: 'Cocktails' };
    const sent = await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS, PHOTOS]) }),
      'PUT /api/events/ev_1/schedule/items/it_drinks': () => problem('not_found', 404),
      'POST /api/events/ev_1/schedule/items': () =>
        json({ schedule: schedule([again, PHOTOS]), itemId: 'it_again' }, 201),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome drinks' }));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Cocktails' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save item' }));

    await waitFor(() => expect(document.activeElement?.id).toBe('ro-gone'));
    expect(document.getElementById('ro-gone')?.textContent).toBe(
      'Someone else deleted this item while you had it open. Nothing was saved.',
    );
    expect(screen.getByRole('heading', { name: 'Edit item' })).toBeDefined();
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Cocktails');
    expect(screen.queryByRole('button', { name: 'Delete item…' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save item' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Add it again' }));

    expect(await screen.findByText('Cocktails added.')).toBeDefined();
    const posted = sent.filter(({ line }) => line === 'POST /api/events/ev_1/schedule/items');
    expect(posted).toHaveLength(1);
    expect(posted[0]?.body).toMatchObject({ title: 'Cocktails', startsAt: '2030-11-15T18:00' });
    expect(sent.filter(({ line }) => line.startsWith('PUT'))).toHaveLength(1);
  });

  it('Add it again is held to the 200 limit before sending', async () => {
    const sent = await onSchedule({
      'GET /api/events/ev_1/schedule': () =>
        json({ schedule: schedule([DRINKS, PHOTOS], { itemsMaximum: 2 }) }),
      'PUT /api/events/ev_1/schedule/items/it_drinks': () => problem('not_found', 404),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome drinks' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save item' }));
    await waitFor(() => expect(document.activeElement?.id).toBe('ro-gone'));

    fireEvent.click(screen.getByRole('button', { name: 'Add it again' }));

    await waitFor(() => expect(document.activeElement?.id).toBe('ro-limit'));
    expect(
      sent.filter(({ line }) => line.startsWith('POST /api/events/ev_1/schedule/items')),
    ).toEqual([]);
  });

  it('says a failed save with the ✕ ring, keeps what was entered, and Save item retries', async () => {
    await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS, PHOTOS]) }),
      'PUT /api/events/ev_1/schedule/items/it_drinks': () => problem('internal_error', 500),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome drinks' }));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Cocktails' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save item' }));

    await waitFor(() => expect(document.activeElement?.id).toBe('ro-failed'));
    const notice = document.getElementById('ro-failed');
    expect(notice?.textContent).toBe('Not saved. What you entered is still here. Try again.');
    expect(notice?.querySelector('.ro-ring')).not.toBeNull();
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Cocktails');
    expect(screen.getByRole('button', { name: 'Save item' })).toBeDefined();
  });

  it('a failed delete closes the confirm back to the footer and keeps the row', async () => {
    await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS, PHOTOS]) }),
      'DELETE /api/events/ev_1/schedule/items/it_drinks': () => problem('internal_error', 500),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome drinks' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete item…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete item' }));

    await waitFor(() => expect(document.activeElement?.id).toBe('ro-failed'));
    expect(document.getElementById('ro-failed')?.textContent).toBe(
      'Not deleted. Nothing was changed. Try again.',
    );
    expect(screen.queryByText('Delete Welcome drinks?')).toBeNull();
    expect(screen.getByRole('button', { name: 'Delete item…' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Welcome drinks' })).toBeDefined();
  });

  it('a failed Undo says so with the ✕ ring, and shows no tick', async () => {
    await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS, PHOTOS]) }),
      'DELETE /api/events/ev_1/schedule/items/it_drinks': () =>
        json({ schedule: schedule([PHOTOS]) }),
      'POST /api/events/ev_1/schedule/items': () => problem('internal_error', 500),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome drinks' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete item…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete item' }));
    expect(await screen.findByText('Welcome drinks deleted.')).toBeDefined();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    });

    await waitFor(() => expect(document.activeElement?.id).toBe('ro-unsaid'));
    const line = document.getElementById('ro-unsaid');
    expect(line?.getAttribute('role')).toBe('alert');
    expect(line?.textContent).toBe(
      'Welcome drinks was not brought back. Add it again with Add item.',
    );
    expect(line?.querySelector('.ro-ring')).not.toBeNull();
    expect(document.querySelector('.mn-said')?.textContent).toBe('');
    expect(document.querySelector('.mn-said svg')).toBeNull();
  });
});

class StubSource {
  static readonly CLOSED = 2;
  static made: StubSource[] = [];

  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((message: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;

  readonly url: string;

  constructor(url: string | URL) {
    this.url = String(url);
    StubSource.made.push(this);
  }

  close(): void {
    this.readyState = StubSource.CLOSED;
  }

  publish(data: unknown): void {
    act(() => this.onmessage?.({ data: JSON.stringify(data) }));
  }
}

describe('The Schedule’s form, while the hub moves the items (sc-3893)', () => {
  const before = config();

  beforeEach(() => {
    __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
    StubSource.made = [];
    vi.stubGlobal('EventSource', StubSource);
  });

  afterEach(() => {
    __setConfig(before);
    vi.unstubAllGlobals();
  });

  const hub = () =>
    json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() });

  it('saves with the version the form opened with, not the one the hub delivered since', async () => {
    const theirs = { ...DRINKS, title: 'Drinks on the lawn', version: 2 };
    const sent = await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS]) }),
      'POST /api/events/ev_1/schedule/subscriptions': hub,
      'PUT /api/events/ev_1/schedule/items/it_drinks': () =>
        problem('precondition_failed', 412, { current: theirs, changedBy: 'Kemi' }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome drinks' }));
    const scheduled = () => StubSource.made.filter((one) => one.url.includes('schedule'));
    await waitFor(() => expect(scheduled()).toHaveLength(1));
    scheduled()[0]!.publish(schedule([theirs]));

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Cocktails' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save item' }));

    await waitFor(() => expect(document.activeElement?.id).toBe('ro-conflict'));
    expect(sent.filter(({ line }) => line.startsWith('PUT')).map(({ ifMatch }) => ifMatch)).toEqual(
      ['"1"'],
    );
  });

  it('says the item is gone when the hub drops it from an open form, and adds nothing unasked', async () => {
    const sent = await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS, PHOTOS]) }),
      'POST /api/events/ev_1/schedule/subscriptions': hub,
      'PUT /api/events/ev_1/schedule/items/it_drinks': () => problem('not_found', 404),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome drinks' }));
    const scheduled = () => StubSource.made.filter((one) => one.url.includes('schedule'));
    await waitFor(() => expect(scheduled()).toHaveLength(1));
    scheduled()[0]!.publish(schedule([PHOTOS]));

    fireEvent.click(screen.getByRole('button', { name: 'Save item' }));

    await waitFor(() => expect(document.activeElement?.id).toBe('ro-gone'));
    expect(document.getElementById('ro-gone')?.textContent).toContain(
      'Someone else deleted this item while you had it open. Nothing was saved.',
    );
    expect(screen.getByRole('button', { name: 'Add it again' })).toBeDefined();
    expect(
      sent.filter(({ line }) => line.startsWith('POST /api/events/ev_1/schedule/items')),
    ).toEqual([]);
  });
});

describe('Show on a screen (sc-3897)', () => {
  const LINKS = {
    links: [
      { place: null, token: 'tok_main', replacedAt: null },
      { place: 'Garden', token: 'tok_garden', replacedAt: null },
    ],
  };
  const withLinks = (more: Record<string, Answer> = {}) => ({
    'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS, PHOTOS]) }),
    'GET /api/events/ev_1/screen-links': () => json(LINKS),
    ...more,
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const said = () => document.querySelector('.ss-said')?.textContent;
  const rowsOf = () =>
    within(screen.getByRole('dialog', { name: 'Show on a screen' })).findAllByRole('listitem');

  it('is offered only to those who manage the run of show', async () => {
    await onSchedule(
      withLinks(),
      OWNER_PERMISSIONS.filter((one) => one !== 'run_of_show.manage'),
    );
    await screen.findByRole('link', { name: 'Run view' });

    expect(screen.queryByRole('button', { name: 'Show on a screen' })).toBeNull();
  });

  it('lists a link for each place, Main first, with its three actions', async () => {
    await onSchedule(withLinks());
    fireEvent.click(await screen.findByRole('button', { name: 'Show on a screen' }));

    const dialog = screen.getByRole('dialog', { name: 'Show on a screen' });
    await within(dialog).findByText(`${window.location.origin}/s/tok_garden`);
    expect(document.activeElement?.id).toBe('ss-title');
    const rows = within(dialog).getAllByRole('listitem');
    expect(rows.map((row) => within(row).getByRole('heading').textContent)).toEqual([
      'Main',
      'Garden',
    ]);
    expect(within(rows[1]!).getByRole('link', { name: 'Open here' }).getAttribute('href')).toBe(
      `${window.location.origin}/s/tok_garden`,
    );
    expect(within(rows[1]!).getByRole('button', { name: 'Copy screen link' })).toBeDefined();
    expect(within(rows[1]!).getByRole('button', { name: 'Replace link' })).toBeDefined();
  });

  it('says the link was copied only once the clipboard took it', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    await onSchedule(withLinks());
    fireEvent.click(await screen.findByRole('button', { name: 'Show on a screen' }));
    const row = (await rowsOf())[1]!;

    fireEvent.click(within(row).getByRole('button', { name: 'Copy screen link' }));

    await waitFor(() => expect(said()).toBe('Screen link for Garden copied.'));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/s/tok_garden`);
  });

  it('selects the link when the browser refuses to copy', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: { writeText: () => Promise.reject(new Error('denied')) },
    });
    await onSchedule(withLinks());
    fireEvent.click(await screen.findByRole('button', { name: 'Show on a screen' }));
    const row = (await rowsOf())[1]!;

    fireEvent.click(within(row).getByRole('button', { name: 'Copy screen link' }));

    await waitFor(() =>
      expect(said()).toBe(
        'Could not copy here. The link for Garden is selected: press Ctrl+C or Command+C.',
      ),
    );
    expect(window.getSelection()?.toString()).toBe(`${window.location.origin}/s/tok_garden`);
  });

  it('asks in the row before replacing, then shows the new link and when it was replaced', async () => {
    const sent = await onSchedule(
      withLinks({
        'POST /api/events/ev_1/screen-links/replace': () =>
          json({
            links: [
              LINKS.links[0],
              { place: 'Garden', token: 'tok_new', replacedAt: '2030-11-15T17:25:00+00:00' },
            ],
          }),
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Show on a screen' }));
    const row = (await rowsOf())[1]!;

    fireEvent.click(within(row).getByRole('button', { name: 'Replace link' }));

    const ask = within(row).getByRole('group', { name: 'Replace the screen link for Garden?' });
    expect(document.activeElement?.textContent).toBe('Keep this link');
    fireEvent.click(within(ask).getByRole('button', { name: 'Replace link' }));

    await within(row).findByText(`${window.location.origin}/s/tok_new`);
    expect(within(row).getByText('Replaced at 17:25. The old link shows nothing.')).toBeDefined();
    expect(said()).toBe('Screen link for Garden replaced.');
    expect(sent.find(({ line }) => line.endsWith('/replace'))?.body).toEqual({ place: 'Garden' });
    expect(document.activeElement).toBe(within(row).getByRole('button', { name: 'Replace link' }));
  });

  it('holds three rows and says so while the links load', async () => {
    await onSchedule(
      withLinks({ 'GET /api/events/ev_1/screen-links': () => new Promise(() => {}) }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Show on a screen' }));

    const dialog = screen.getByRole('dialog', { name: 'Show on a screen' });
    expect(within(dialog).queryAllByRole('listitem')).toHaveLength(0);
    expect(dialog.querySelectorAll('.skeleton-row')).toHaveLength(3);
    expect(within(dialog).getByRole('status').textContent).toBe('Loading the screen links…');
  });

  it('says the links did not load, and Try again loads them', async () => {
    let asks = 0;
    await onSchedule(
      withLinks({
        'GET /api/events/ev_1/screen-links': () =>
          ++asks === 1 ? problem('internal', 500) : json(LINKS),
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Show on a screen' }));
    const dialog = screen.getByRole('dialog', { name: 'Show on a screen' });

    await waitFor(() =>
      expect(within(dialog).getByRole('status').textContent).toBe('The screen links did not load.'),
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Try again' }));

    expect(within(dialog).getByRole('status').textContent).toBe('Loading the screen links…');
    expect(await rowsOf()).toHaveLength(2);
  });

  it('keeps the old link when Replace link fails, back on that row’s Replace link', async () => {
    await onSchedule(
      withLinks({
        'POST /api/events/ev_1/screen-links/replace': () => problem('internal', 500),
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Show on a screen' }));
    const row = (await rowsOf())[1]!;

    fireEvent.click(within(row).getByRole('button', { name: 'Replace link' }));
    const ask = within(row).getByRole('group', { name: 'Replace the screen link for Garden?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Replace link' }));

    await waitFor(() =>
      expect(said()).toBe(
        'The link for Garden was not replaced, so the old link still works. Try again.',
      ),
    );
    expect(within(row).queryByRole('group')).toBeNull();
    expect(within(row).getByText(`${window.location.origin}/s/tok_garden`)).toBeDefined();
    expect(within(row).queryByText(/Replaced at/)).toBeNull();
    expect(document.activeElement).toBe(within(row).getByRole('button', { name: 'Replace link' }));
  });

  it.each([
    {
      outcome: 'success',
      answer: () =>
        json({
          links: [
            LINKS.links[0],
            { place: 'Garden', token: 'tok_new', replacedAt: '2030-11-15T17:25:00+00:00' },
          ],
        }),
      words: 'Screen link for Garden replaced.',
      token: 'tok_new',
      replaced: 1,
    },
    {
      outcome: 'refusal',
      answer: () => problem('internal', 500),
      words: 'The link for Garden was not replaced, so the old link still works. Try again.',
      token: 'tok_garden',
      replaced: 0,
    },
  ])(
    'has focus on that row’s Replace link when the $outcome first shows (sc-202189)',
    async ({ answer, words, token, replaced }) => {
      const held = heldAnswer();
      await onSchedule(
        withLinks({ 'POST /api/events/ev_1/screen-links/replace': () => held.answer }),
      );
      fireEvent.click(await screen.findByRole('button', { name: 'Show on a screen' }));
      const row = (await rowsOf())[1]!;
      fireEvent.click(within(row).getByRole('button', { name: 'Replace link' }));
      const ask = within(row).getByRole('group', { name: 'Replace the screen link for Garden?' });
      fireEvent.click(within(ask).getByRole('button', { name: 'Replace link' }));

      const focused = focusWhenSaid(words);
      held.release(answer());

      expect(await focused).toBe(within(row).getByRole('button', { name: 'Replace link' }));
      expect(within(row).queryByRole('group')).toBeNull();
      expect(within(row).getByText(`${window.location.origin}/s/${token}`)).toBeDefined();
      expect(within(row).queryAllByText(/Replaced at/)).toHaveLength(replaced);
    },
  );

  it('keeps the link when Keep this link is pressed, back on that row’s Replace link', async () => {
    const sent = await onSchedule(withLinks());
    fireEvent.click(await screen.findByRole('button', { name: 'Show on a screen' }));
    const row = (await rowsOf())[0]!;

    fireEvent.click(within(row).getByRole('button', { name: 'Replace link' }));
    fireEvent.click(within(row).getByRole('button', { name: 'Keep this link' }));

    expect(within(row).getByRole('button', { name: 'Copy screen link' })).toBeDefined();
    expect(document.activeElement).toBe(within(row).getByRole('button', { name: 'Replace link' }));
    expect(sent.some(({ line }) => line.endsWith('/replace'))).toBe(false);
  });
});

describe('Schedule links (sc-212706, sc-3896)', () => {
  const LINKS = {
    links: [
      { owner: 'Ebele Nwosu', token: 'tok_ebele', replacedAt: null },
      { owner: 'Tunde', token: 'tok_tunde', replacedAt: null },
    ],
  };
  const TUNDE = item('it_toasts', 'Toasts', '2030-11-15T20:00:00+00:00', '2030-11-15', {
    ownerName: 'Tunde',
  });
  const withLinks = (more: Record<string, Answer> = {}) => ({
    'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS, PHOTOS, TUNDE]) }),
    'GET /api/events/ev_1/cue-links': () => json(LINKS),
    'GET /api/events/ev_1/crew-link': () => json({ token: 'tok_crew', replacedAt: null }),
    ...more,
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const said = () => document.querySelector('.ss-said')?.textContent;
  const rowsOf = () =>
    within(screen.getByRole('dialog', { name: 'Schedule links' })).findAllByRole('listitem');

  it('is offered only to those who manage the run of show', async () => {
    await onSchedule(
      withLinks(),
      OWNER_PERMISSIONS.filter((one) => one !== 'run_of_show.manage'),
    );
    await screen.findByRole('link', { name: 'Run view' });

    expect(screen.queryByRole('button', { name: 'Schedule links' })).toBeNull();
  });

  const crewOf = async () =>
    within(screen.getByRole('dialog', { name: 'Schedule links' })).findByRole('region', {
      name: 'Crew link',
    });

  it('is offered from the first item, with the crew link alone while no item has an owner', async () => {
    await onSchedule(
      withLinks({
        'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([PHOTOS]) }),
        'GET /api/events/ev_1/cue-links': () => json({ links: [] }),
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule links' }));

    expect(await crewOf()).toBeDefined();
    expect(screen.queryByRole('region', { name: 'Cue links' })).toBeNull();
  });

  it('is not offered on an empty schedule', async () => {
    await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([]) }),
    });
    await screen.findAllByRole('button', { name: 'Add item' });

    expect(screen.queryByRole('button', { name: 'Schedule links' })).toBeNull();
  });

  it.each([
    ['Finished', EVENT.endsAt],
    ['called off', '2030-11-01T09:00:00+00:00'],
  ])('is not offered once the event is %s, owners or not', async (_, concludedAt) => {
    await onSchedule(
      withLinks({
        'GET /api/events/ev_1': () =>
          json({ event: { ...EVENT, status: 'ended', phase: 'finished', concludedAt } }),
      }),
    );
    await screen.findByRole('link', { name: 'Run view' });

    expect(screen.queryByRole('button', { name: 'Schedule links' })).toBeNull();
  });

  it('closes when the event finishes, with focus on the Schedule’s heading', async () => {
    await onSchedule(withLinks());
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule links' }));
    await crewOf();

    try {
      vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(EVENT.endsAt) + 1000 });
      act(() => void document.dispatchEvent(new Event('visibilitychange')));

      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Schedule links' })).toBeNull();
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    } finally {
      vi.useRealTimers();
    }
  });

  describe('while a colleague changes the event (sc-215890)', () => {
    const MINUTE = 60_000;
    const FIRST_END = Date.parse(EVENT.endsAt);
    const LATER_END = '2030-11-16T18:00:00+00:00';
    let now = 0;
    let told: () => Response = () => json({});

    const tagged = (more: Record<string, unknown>, version: number) => () =>
      new Response(JSON.stringify({ event: { ...EVENT, ...more } }), {
        headers: {
          ETag: `"${version}"`,
          'Content-Type': 'application/json',
          Date: new Date(now).toUTCString(),
        },
      });
    const HAPPENING = { phase: 'happening_now' };
    const OVER = { status: 'ended', phase: 'finished', concludedAt: '2030-11-16T14:00:00+00:00' };
    const CALLED_OFF = { ...OVER, concludedAt: '2030-11-01T09:00:00+00:00' };
    const later = async (ms: number) => {
      for (let passed = 0; passed < ms; passed += 5_000) {
        now += 5_000;
        await act(() => vi.advanceTimersByTimeAsync(5_000));
      }
    };
    const button = () => screen.queryByRole('button', { name: 'Schedule links' });
    const heading = () => screen.getByRole('heading', { level: 1 });
    const seen = (state: 'visible' | 'hidden') => {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
      document.dispatchEvent(new Event('visibilitychange'));
    };

    async function opened(
      first: () => Response,
      at: number,
      { permissions, view = '' }: { permissions?: string[]; view?: string } = {},
    ) {
      now = at;
      told = first;
      vi.useFakeTimers({ now });
      const answers = withLinks({ 'GET /api/events/ev_1': () => told() });
      const sent = await onSchedule(answers, permissions, view);
      await later(5_000);

      return sent;
    }

    afterEach(() => {
      vi.useRealTimers();
      serverClock.observe(new Date().toUTCString());
    });

    it.each([
      ['calls it off', tagged({}, 1), Date.parse('2030-11-01T08:00:00Z'), CALLED_OFF],
      ['ends it', tagged(HAPPENING, 1), FIRST_END - 60 * MINUTE, OVER],
    ])('closes the dialog within a minute when a colleague %s', async (_, first, at, ended) => {
      await opened(first, at, { view: '?view=schedule' });
      fireEvent.click(button() as HTMLElement);
      await later(5_000);
      expect(screen.getByRole('button', { name: 'Copy crew link' })).toBeDefined();
      const focus = vi.spyOn(HTMLElement.prototype, 'focus');

      told = tagged(ended, 2);
      await later(MINUTE);

      expect(screen.queryByRole('dialog')).toBeNull();
      expect(button()).toBeNull();
      expect(document.activeElement).toBe(heading());
      expect(focus.mock.calls.at(-1)).toEqual([{ preventScroll: true }]);
      expect(screen.queryByRole('navigation', { name: 'Schedule or run of show' })).toBeNull();
    });

    it('moves focus from Schedule links to the heading when the button goes', async () => {
      await opened(tagged(HAPPENING, 1), FIRST_END - 60 * MINUTE, { view: '?view=schedule' });
      act(() => button()?.focus());

      told = tagged(OVER, 2);
      await later(MINUTE);

      expect(button()).toBeNull();
      expect(document.activeElement).toBe(heading());
    });

    it('keeps the dialog open past the old end once the end has moved later', async () => {
      await opened(tagged(HAPPENING, 1), FIRST_END - 2 * MINUTE, { view: '?view=schedule' });
      fireEvent.click(button() as HTMLElement);

      told = tagged({ ...HAPPENING, endsAt: LATER_END }, 2);
      await later(5 * MINUTE);

      expect(now).toBeGreaterThan(FIRST_END);
      expect(screen.getByRole('dialog', { name: 'Schedule links' })).toBeDefined();
      expect(button()).not.toBeNull();
    });

    it.each([
      ['at the address the switch opens', '?view=schedule'],
      ['from Run of show', ''],
    ])(
      'offers the links again when the old end passed first, %s, with the form kept and the dialog shut',
      async (_, view) => {
        await opened(tagged(HAPPENING, 1), FIRST_END - MINUTE, { view });
        if (view !== '') fireEvent.click(button() as HTMLElement);
        await later(MINUTE + 15_000);
        expect(button()).toBeNull();
        expect(screen.queryByRole('dialog')).toBeNull();
        fireEvent.click(screen.getAllByRole('button', { name: 'Add item' })[0] as HTMLElement);
        fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Fireworks' } });

        told = tagged({ ...HAPPENING, endsAt: LATER_END }, 2);
        await later(MINUTE);

        expect(button()).not.toBeNull();
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(screen.getByLabelText<HTMLInputElement>('Title').value).toBe('Fireworks');
      },
    );

    it.each([
      ['resumes a paused event', { status: 'paused', phase: 'paused' }],
      ['makes a draft live', { status: 'draft', phase: 'draft' }],
    ])('keeps the open form when a colleague %s during its hours', async (_, before) => {
      await opened(tagged(before, 1), FIRST_END - 60 * MINUTE);
      fireEvent.click(screen.getAllByRole('button', { name: 'Add item' })[0] as HTMLElement);
      const title = screen.getByLabelText<HTMLInputElement>('Title');
      fireEvent.change(title, { target: { value: 'Fireworks' } });

      told = tagged(HAPPENING, 2);
      await later(MINUTE);

      expect(screen.getByRole('navigation', { name: 'Schedule or run of show' })).toBeDefined();
      expect(heading().textContent).toContain('Schedule');
      expect(screen.getByLabelText('Title')).toBe(title);
      expect(title.value).toBe('Fireworks');
    });

    it.each([
      ['on this page’s clock', false],
      ['and a read brings it before this page’s clock ticks', true],
    ])('still opens Run of show when the start passes %s', async (_, readFirst) => {
      const start = Date.parse(EVENT.startsAt);
      await opened(tagged({}, 1), start - 20_000);
      await later(20_000);
      expect(now).toBeGreaterThan(start);
      expect(heading().textContent).toContain('Schedule');

      if (readFirst) {
        told = tagged(HAPPENING, 1);
        act(() => void window.dispatchEvent(new Event('online')));
      }
      await later(15_000);

      expect(heading().textContent).toContain('Run of show');
    });

    it('takes a phase the server has moved on to at the same version', async () => {
      await opened(tagged({}, 1), Date.parse('2030-11-01T08:00:00Z'));
      expect(button()).not.toBeNull();

      told = tagged({ phase: 'finished' }, 1);
      await later(MINUTE);
      expect(button()).toBeNull();
    });

    it('asks nothing in the background, and at once when it is back in view or online', async () => {
      const sent = await opened(tagged({}, 1), Date.parse('2030-11-01T08:00:00Z'));
      const reads = () => sent.filter(({ line }) => line === 'GET /api/events/ev_1').length;

      act(() => seen('hidden'));
      const before = reads();
      await later(5 * MINUTE);
      expect(reads()).toBe(before);

      act(() => seen('visible'));
      await later(5_000);
      expect(reads()).toBe(before + 1);
      act(() => void window.dispatchEvent(new Event('online')));
      await later(5_000);
      expect(reads()).toBe(before + 2);

      told = tagged(CALLED_OFF, 2);
      act(() => seen('hidden'));
      act(() => seen('visible'));
      await later(5_000);
      expect(button()).toBeNull();
    });

    it('keeps the page and the open form when the event cannot be read, and catches up later', async () => {
      await opened(tagged({}, 1), Date.parse('2030-11-01T08:00:00Z'));
      fireEvent.click(screen.getByRole('button', { name: 'Add item' }));
      fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Fireworks' } });
      const title = screen.getByLabelText('Title');

      told = () => problem('server_error', 500);
      await later(2 * MINUTE);
      expect(button()).not.toBeNull();
      expect(screen.queryByRole('alert')).toBeNull();

      told = tagged(CALLED_OFF, 2);
      await later(MINUTE);
      expect(button()).toBeNull();
      expect(screen.getByLabelText('Title')).toBe(title);
      expect((title as HTMLInputElement).value).toBe('Fireworks');
    });

    it('keeps the page when the read after coming back online is refused', async () => {
      await opened(tagged({}, 1), Date.parse('2030-11-01T08:00:00Z'));

      told = () => problem('server_error', 500);
      act(() => connection.deviceOffline());
      act(() => connection.deviceOnline());
      await later(5_000);

      expect(button()).not.toBeNull();
      expect(screen.queryByText('Could not load this event.')).toBeNull();
    });

    it('never offers the links to a member who does not manage the run of show', async () => {
      const permissions = OWNER_PERMISSIONS.filter((one) => one !== 'run_of_show.manage');
      await opened(tagged({ ...HAPPENING, permissions }, 1), FIRST_END - MINUTE, {
        view: '?view=schedule',
      });
      expect(button()).toBeNull();

      await later(2 * MINUTE);
      expect(button()).toBeNull();
      told = tagged({ ...HAPPENING, permissions, endsAt: LATER_END }, 2);
      await later(MINUTE);
      expect(button()).toBeNull();
      expect(heading()).toBeDefined();
    });
  });

  it('puts the crew link first, warned about before Copy, with Preview and Replace link', async () => {
    await onSchedule(withLinks());
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule links' }));
    const crew = await crewOf();
    const copy = within(crew).getByRole('button', { name: 'Copy crew link' });
    const warning = within(crew).getByText(
      'Anyone with this link can see the full schedule, including items hidden from guests. Titles, places and roles appear as entered and may contain people’s names.',
    );

    expect(
      within(screen.getByRole('dialog'))
        .getAllByRole('heading', { level: 3 })
        .map((one) => one.textContent),
    ).toEqual(['Crew link', 'Cue links']);
    expect(warning.compareDocumentPosition(copy)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(copy.getAttribute('aria-describedby')).toBe(warning.id);
    expect(within(crew).getByText(`${window.location.origin}/crew/tok_crew`)).toBeDefined();
    expect(within(crew).getByRole('link', { name: 'Preview' }).getAttribute('href')).toBe(
      '/app/events/ev_1/schedule/crew',
    );
  });

  it('names the crew link when it was copied, and selects it when the browser refuses', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    await onSchedule(withLinks());
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule links' }));
    const copy = within(await crewOf()).getByRole('button', { name: 'Copy crew link' });

    fireEvent.click(copy);
    await waitFor(() => expect(said()).toBe('Crew link copied.'));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/crew/tok_crew`);

    writeText.mockImplementation(() => Promise.reject(new Error('denied')));
    fireEvent.click(copy);
    await waitFor(() =>
      expect(said()).toBe(
        'Could not copy here. The crew link is selected. Press Ctrl+C or Command+C.',
      ),
    );
    expect(window.getSelection()?.toString()).toBe(`${window.location.origin}/crew/tok_crew`);
  });

  it('replaces the crew link alone, asking first', async () => {
    const sent = await onSchedule(
      withLinks({
        'POST /api/events/ev_1/crew-link/replace': () =>
          json({ token: 'tok_new', replacedAt: '2030-11-15T17:25:00+00:00' }),
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule links' }));
    const crew = await crewOf();

    fireEvent.click(within(crew).getByRole('button', { name: 'Replace link' }));
    const ask = within(crew).getByRole('group', { name: 'Replace the crew link?' });
    expect(document.activeElement?.textContent).toBe('Keep this link');
    fireEvent.click(within(ask).getByRole('button', { name: 'Replace link' }));

    await within(crew).findByText(`${window.location.origin}/crew/tok_new`);
    expect(said()).toBe('Crew link replaced.');
    expect(screen.getByText(`${window.location.origin}/c/tok_tunde`)).toBeDefined();
    expect(sent.filter(({ line }) => line.endsWith('/replace'))).toHaveLength(1);
  });

  it('keeps the old crew link when it was not replaced', async () => {
    await onSchedule(
      withLinks({ 'POST /api/events/ev_1/crew-link/replace': () => problem('internal', 500) }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule links' }));
    const crew = await crewOf();
    fireEvent.click(within(crew).getByRole('button', { name: 'Replace link' }));
    fireEvent.click(
      within(within(crew).getByRole('group')).getByRole('button', { name: 'Replace link' }),
    );

    await waitFor(() =>
      expect(said()).toBe('Could not replace the crew link. The old link still works. Try again.'),
    );
    expect(within(crew).getByText(`${window.location.origin}/crew/tok_crew`)).toBeDefined();
    expect(document.activeElement).toBe(within(crew).getByRole('button', { name: 'Replace link' }));
  });

  const lost = () => Promise.reject(new TypeError('Failed to fetch'));

  it.each([
    ['the answer was lost', lost],
    ['a proxy answered for the API', () => new Response('Gateway Timeout', { status: 504 })],
  ])('shows the new crew link when it was replaced but %s', async (_, answer) => {
    let token = 'tok_crew';
    await onSchedule(
      withLinks({
        'GET /api/events/ev_1/crew-link': () => json({ token, replacedAt: null }),
        'POST /api/events/ev_1/crew-link/replace': () => {
          token = 'tok_new';

          return answer();
        },
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule links' }));
    const crew = await crewOf();
    fireEvent.click(within(crew).getByRole('button', { name: 'Replace link' }));
    fireEvent.click(
      within(within(crew).getByRole('group')).getByRole('button', { name: 'Replace link' }),
    );

    await waitFor(() => expect(said()).toBe('Crew link replaced.'));
    expect(within(crew).getByText(`${window.location.origin}/crew/tok_new`)).toBeDefined();
    expect(document.activeElement).toBe(within(crew).getByRole('button', { name: 'Replace link' }));
  });

  it('shows an owner’s new cue link when it was replaced but the answer was lost', async () => {
    let links = LINKS.links;
    await onSchedule(
      withLinks({
        'GET /api/events/ev_1/cue-links': () => json({ links }),
        'POST /api/events/ev_1/cue-links/replace': () => {
          links = [LINKS.links[0]!, { owner: 'Tunde', token: 'tok_new', replacedAt: null }];

          return lost();
        },
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule links' }));
    const row = (await rowsOf())[1]!;
    fireEvent.click(within(row).getByRole('button', { name: 'Replace link' }));
    fireEvent.click(
      within(within(row).getByRole('group')).getByRole('button', { name: 'Replace link' }),
    );

    await waitFor(() => expect(said()).toBe('Cue link for Tunde replaced.'));
    expect(within(row).getByText(`${window.location.origin}/c/tok_new`)).toBeDefined();
  });

  it('says the old crew link still works when the request never reached the API', async () => {
    await onSchedule(withLinks({ 'POST /api/events/ev_1/crew-link/replace': lost }));
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule links' }));
    const crew = await crewOf();
    fireEvent.click(within(crew).getByRole('button', { name: 'Replace link' }));
    fireEvent.click(
      within(within(crew).getByRole('group')).getByRole('button', { name: 'Replace link' }),
    );

    await waitFor(() =>
      expect(said()).toBe('Could not replace the crew link. The old link still works. Try again.'),
    );
    expect(within(crew).getByText(`${window.location.origin}/crew/tok_crew`)).toBeDefined();
  });

  it('claims nothing of the old link when the links cannot be read again, and offers Try again', async () => {
    let online = true;
    await onSchedule(
      withLinks({
        'GET /api/events/ev_1/crew-link': () =>
          online ? json({ token: 'tok_crew', replacedAt: null }) : lost(),
        'POST /api/events/ev_1/crew-link/replace': () => {
          online = false;

          return lost();
        },
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule links' }));
    const crew = await crewOf();
    fireEvent.click(within(crew).getByRole('button', { name: 'Replace link' }));
    fireEvent.click(
      within(within(crew).getByRole('group')).getByRole('button', { name: 'Replace link' }),
    );

    await waitFor(() => expect(said()).toBe('The schedule links did not load.'));
    expect(screen.queryByRole('button', { name: 'Copy crew link' })).toBeNull();
    expect(document.activeElement?.id).toBe('cl-title');
    online = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await crewOf()).toBeDefined();
  });

  it('says the links did not load when either kind fails, and Try again loads both', async () => {
    let asks = 0;
    await onSchedule(
      withLinks({
        'GET /api/events/ev_1/crew-link': () => {
          asks += 1;

          return asks === 1
            ? problem('internal', 500)
            : json({ token: 'tok_crew', replacedAt: null });
        },
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule links' }));

    await waitFor(() => expect(said()).toBe('The schedule links did not load.'));
    expect(screen.queryByRole('region', { name: 'Cue links' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await crewOf()).toBeDefined();
    expect(await rowsOf()).toHaveLength(2);
  });

  it('previews what the crew link shows, opening at the current day', async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    const day = (on: string, title: string, state: string) => ({
      day: on,
      items: [
        {
          id: `it_${title}`,
          title,
          place: 'Hall',
          role: 'MC',
          lengthMinutes: 30,
          startsAt: `${on}T19:00:00+00:00`,
          state,
        },
      ],
    });
    await onSchedule(
      withLinks({
        'GET /api/events/ev_1/crew-link/preview': () =>
          json({
            kind: 'order',
            eventId: 'ev_1',
            locale: 'fr',
            at: '2030-11-16T10:00:00+00:00',
            opensAt: '2030-11-16',
            days: [day('2030-11-15', 'Drinks', 'done'), day('2030-11-16', 'Brunch', 'now')],
          }),
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule links' }));

    fireEvent.click(within(await crewOf()).getByRole('link', { name: 'Preview' }));

    expect(await screen.findByRole('heading', { name: 'Event schedule' })).toBeDefined();
    expect(screen.getByText('This is what the crew sees, in your language.')).toBeDefined();
    expect(screen.getAllByRole('listitem').map((one) => one.textContent)).toEqual([
      '19:00\u00a030 min\u00a0Done\u00a0Drinks\u00a0Hall · MC',
      '19:00\u00a030 min\u00a0Now\u00a0Brunch\u00a0Hall · MC',
    ]);
    expect(scrolled.mock.contexts).toEqual([
      screen.getByRole('heading', { name: 'Saturday, November 16' }),
    ]);
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('lists a link for each owner with Copy cue link, Preview as and Replace link', async () => {
    await onSchedule(withLinks());
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule links' }));

    const dialog = screen.getByRole('dialog', { name: 'Schedule links' });
    await within(dialog).findByText(`${window.location.origin}/c/tok_tunde`);
    expect(document.activeElement?.id).toBe('cl-title');
    const rows = within(dialog).getAllByRole('listitem');
    expect(rows.map((row) => within(row).getByRole('heading').textContent)).toEqual([
      'Ebele Nwosu',
      'Tunde',
    ]);
    expect(
      within(rows[1]!).getByRole('link', { name: 'Preview as Tunde' }).getAttribute('href'),
    ).toBe('/app/events/ev_1/schedule/cues/Tunde');
    expect(within(rows[1]!).getByRole('button', { name: 'Copy cue link' })).toBeDefined();
    expect(within(rows[1]!).getByRole('button', { name: 'Replace link' })).toBeDefined();
  });

  it('says the link was copied only once the clipboard took it', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    await onSchedule(withLinks());
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule links' }));
    const row = (await rowsOf())[1]!;

    fireEvent.click(within(row).getByRole('button', { name: 'Copy cue link' }));

    await waitFor(() => expect(said()).toBe('Cue link for Tunde copied.'));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/c/tok_tunde`);
  });

  it('asks in the row before replacing, then shows the new link and when it was replaced', async () => {
    const sent = await onSchedule(
      withLinks({
        'POST /api/events/ev_1/cue-links/replace': () =>
          json({
            links: [
              LINKS.links[0],
              { owner: 'Tunde', token: 'tok_new', replacedAt: '2030-11-15T17:25:00+00:00' },
            ],
          }),
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule links' }));
    const row = (await rowsOf())[1]!;

    fireEvent.click(within(row).getByRole('button', { name: 'Replace link' }));

    const ask = within(row).getByRole('group', { name: 'Replace the cue link for Tunde?' });
    expect(
      within(ask).getByText(
        'A phone showing the old link changes within a minute to say the link does not work, with nothing about the event on it. Copy the new link and send it again.',
      ),
    ).toBeDefined();
    expect(document.activeElement?.textContent).toBe('Keep this link');
    fireEvent.click(within(ask).getByRole('button', { name: 'Replace link' }));

    await within(row).findByText(`${window.location.origin}/c/tok_new`);
    expect(within(row).getByText('Replaced at 17:25. The old link shows nothing.')).toBeDefined();
    expect(said()).toBe('Cue link for Tunde replaced.');
    expect(sent.find(({ line }) => line.endsWith('/replace'))?.body).toEqual({ owner: 'Tunde' });
  });

  it.each([
    {
      outcome: 'success',
      answer: () =>
        json({
          links: [
            LINKS.links[0],
            { owner: 'Tunde', token: 'tok_new', replacedAt: '2030-11-15T17:25:00+00:00' },
          ],
        }),
      words: 'Cue link for Tunde replaced.',
      token: 'tok_new',
      replaced: 1,
    },
    {
      outcome: 'refusal',
      answer: () => problem('internal', 500),
      words: 'The link for Tunde was not replaced, so the old link still works. Try again.',
      token: 'tok_tunde',
      replaced: 0,
    },
  ])(
    'has focus on that row’s Replace link when the $outcome first shows (sc-202189)',
    async ({ answer, words, token, replaced }) => {
      const held = heldAnswer();
      await onSchedule(withLinks({ 'POST /api/events/ev_1/cue-links/replace': () => held.answer }));
      fireEvent.click(await screen.findByRole('button', { name: 'Schedule links' }));
      const row = (await rowsOf())[1]!;
      fireEvent.click(within(row).getByRole('button', { name: 'Replace link' }));
      const ask = within(row).getByRole('group', { name: 'Replace the cue link for Tunde?' });
      fireEvent.click(within(ask).getByRole('button', { name: 'Replace link' }));

      const focused = focusWhenSaid(words);
      held.release(answer());

      expect(await focused).toBe(within(row).getByRole('button', { name: 'Replace link' }));
      expect(within(row).queryByRole('group')).toBeNull();
      expect(within(row).getByText(`${window.location.origin}/c/${token}`)).toBeDefined();
      expect(within(row).queryAllByText(/Replaced at/)).toHaveLength(replaced);
    },
  );

  it('previews exactly what the owner’s link shows, in the member’s language, full width outside the shell', async () => {
    const sent = await onSchedule(
      withLinks({
        'POST /api/events/ev_1/cue-links/preview': () =>
          json({
            kind: 'cues',
            eventId: 'ev_1',
            name: 'Tunde',
            locale: 'fr',
            at: '2030-11-15T19:00:00+00:00',
            role: null,
            place: null,
            left: 1,
            on: {
              id: 'it_toasts',
              title: 'Toasts',
              place: null,
              note: null,
              startsAt: '2030-11-15T20:00:00+00:00',
            },
            later: [],
          }),
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule links' }));
    const row = (await rowsOf())[1]!;

    fireEvent.click(within(row).getByRole('link', { name: 'Preview as Tunde' }));

    expect(await screen.findByRole('heading', { name: 'Your cues, Tunde' })).toBeDefined();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(
      screen.getByText(
        'What Tunde sees on their cue link, in your language. Their phone shows it in theirs. Nothing here changes the event.',
      ),
    ).toBeDefined();
    expect(
      screen.getByText('Times move as the event moves. This screen stays on and stays bright.'),
    ).toBeDefined();
    expect(screen.getByRole('link', { name: 'Back to the schedule' }).getAttribute('href')).toBe(
      '/app/events/ev_1/schedule',
    );
    expect(sent.find(({ line }) => line.endsWith('/preview'))?.body).toEqual({ owner: 'Tunde' });
  });

  it('opened directly, previews in the member’s saved language', async () => {
    signedIn();
    await followAccount({ ...ACCOUNT, locale: 'fr' });
    await setLanguage(null);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
      if (line === 'GET /api/events/ev_1') return json({ event: EVENT });

      return line === 'POST /api/events/ev_1/cue-links/preview'
        ? json({ kind: 'ended', name: 'Tunde', locale: 'en', at: '2030-11-16T04:00:00+00:00' })
        : json({});
    });

    try {
      render(
        <RouterProvider
          router={createMemoryRouter(routes, {
            initialEntries: ['/app/events/ev_1/schedule/cues/Tunde'],
          })}
        />,
      );

      expect(await screen.findByRole('link', { name: 'Retour au programme' })).toBeDefined();
      expect(
        screen.getByText(
          'Ce que Tunde voit avec son lien de consignes, dans votre langue. Son téléphone l’affiche dans la sienne. Rien ici ne modifie l’événement.',
        ),
      ).toBeDefined();
    } finally {
      await followAccount({ ...ACCOUNT, locale: null });
      await setLanguage(null);
    }
  });

  it('says in the frame when the preview did not load, and Try again loads it', async () => {
    let asks = 0;
    await onSchedule(
      withLinks({
        'POST /api/events/ev_1/cue-links/preview': () => {
          asks += 1;

          return asks === 1
            ? problem('server.error', 500)
            : json({ kind: 'ended', name: 'Tunde', locale: 'en', at: '2030-11-16T04:00:00+00:00' });
        },
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule links' }));
    fireEvent.click(within((await rowsOf())[1]!).getByRole('link', { name: 'Preview as Tunde' }));
    const frame = await screen.findByRole('region', { name: 'Preview' });

    await waitFor(() =>
      expect(within(frame).getByRole('status').textContent).toBe('The preview did not load.'),
    );
    expect(screen.getByRole('link', { name: 'Back to the schedule' })).toBeDefined();

    fireEvent.click(within(frame).getByRole('button', { name: 'Try again' }));

    expect(within(frame).getByRole('status').textContent).toBe('Loading the preview…');
    expect(
      await within(frame).findByRole('heading', { name: 'No more cues today.' }),
    ).toBeDefined();
  });
});

const MENU = {
  menu: {
    courses: [
      { id: 'k_starter', name: 'Starter', servedAt: '19:00', scheduleItem: null },
      { id: 'k_main', name: 'Main course', servedAt: '20:30', scheduleItem: null },
    ].map((one) => ({
      ...one,
      answer: 'choose',
      skippable: false,
      dishes: [],
      ownItems: [],
      items: [],
      picksClose: null,
      default: null,
    })),
  },
};

const MAINS = item('it_mains', 'Mains go out', '2030-11-15T20:15:00+00:00', '2030-11-15', {
  course: { id: 'k_main', name: 'Main course' },
});

describe('A schedule item as a course (sc-3898)', () => {
  it('names the course beside the title, to everyone who reads the schedule', async () => {
    await onSchedule(
      { 'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([MAINS]) }) },
      ['events.read', 'run_of_show.read'],
    );

    const pill = await screen.findByText('Course · Main course');
    expect(pill.closest('tr')?.textContent).toContain('Mains go out');
  });

  it('lists the menu’s courses with their served time, links one, and sends its id', async () => {
    const sent = await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS]) }),
      'GET /api/events/ev_1/menu': () => json(MENU),
      'PUT /api/events/ev_1/schedule/items/it_drinks': () =>
        json({ schedule: schedule([DRINKS]), itemId: 'it_drinks' }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome drinks' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Course/ }));
    const list = await screen.findByRole('group', { name: 'Courses on the menu' });
    expect(
      within(list)
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['', 'No course', 'Starter served 19:00', 'Main course served 20:30']);

    fireEvent.click(within(list).getByRole('button', { name: /^Main course/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save item' }));

    await waitFor(() =>
      expect(sent.find(({ line }) => line.startsWith('PUT'))?.body).toMatchObject({
        courseId: 'k_main',
      }),
    );
  });

  it("doesn't say the menu has no courses while it is still loading (sc-104509)", async () => {
    let release: () => void = () => {};
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS]) }),
      'GET /api/events/ev_1/menu': async () => {
        await pending;

        return json(MENU);
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome drinks' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Course/ }));
    const list = await screen.findByRole('group', { name: 'Courses on the menu' });

    expect(screen.queryByText('No courses on the menu yet')).toBeNull();
    release();

    expect(await within(list).findByRole('button', { name: /^Starter/ })).toBeDefined();
    expect(within(list).getByRole('button', { name: /^Main course/ })).toBeDefined();
    expect(screen.queryByText('No courses on the menu yet')).toBeNull();
  });

  it("wraps the ask's buttons and keeps them at least 48 px tall when narrow (sc-104509)", () => {
    expect(cssRule('.ro-ask-acts', SCHEDULE_CSS)).toContain('flex-wrap: wrap;');
    expect(
      cssRule(
        '.ro-ask-acts .desk-text',
        SCHEDULE_CSS.slice(SCHEDULE_CSS.indexOf('(width <= 720px)')),
      ),
    ).toContain('min-height: 48px;');
  });

  it('asks before moving a course held by another item, and shows the other loses it', async () => {
    await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS, MAINS]) }),
      'GET /api/events/ev_1/menu': () => json(MENU),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome drinks' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Course/ }));
    const list = await screen.findByRole('group', { name: 'Courses on the menu' });
    expect(
      within(list).getByRole('button', { name: /Main course.*linked to Mains go out/ }),
    ).toBeDefined();

    fireEvent.click(within(list).getByRole('button', { name: /^Main course/ }));

    expect(await screen.findByText('Main course is linked to Mains go out.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Move the link' }));
    expect(screen.getByText('Mains go out loses this course when you save.')).toBeDefined();
  });

  it('leaves Course out of a save, and does not offer it, without menu.read', async () => {
    const sent = await onSchedule(
      {
        'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([MAINS]) }),
        'PUT /api/events/ev_1/schedule/items/it_mains': () =>
          json({ schedule: schedule([MAINS]), itemId: 'it_mains' }),
      },
      ['events.read', 'run_of_show.read', 'run_of_show.manage'],
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Mains go out' }));
    expect(screen.queryByRole('button', { name: /^Course/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save item' }));

    await waitFor(() => expect(sent.some(({ line }) => line.startsWith('PUT'))).toBe(true));
    expect(sent.find(({ line }) => line.startsWith('PUT'))?.body).not.toHaveProperty('courseId');
    expect(sent.some(({ line }) => line === 'GET /api/events/ev_1/menu')).toBe(false);
  });

  it('shows the notice to a planner only, and dismissing it ends it', async () => {
    const notice = item('it_mains', 'Mains go out', '2030-11-15T20:15:00+00:00', '2030-11-15', {
      courseNotice: true,
    });
    const sent = await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([notice]) }),
      'DELETE /api/events/ev_1/schedule/items/it_mains/course-notice': () =>
        json({ schedule: schedule([{ ...notice, courseNotice: false }]), itemId: 'it_mains' }),
    });

    expect(await screen.findByText('Mains go out is no longer linked to a course.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));

    await waitFor(() =>
      expect(screen.queryByText('Mains go out is no longer linked to a course.')).toBeNull(),
    );
    expect(sent.some(({ line }) => line.startsWith('DELETE'))).toBe(true);
  });

  describe('where focus lands once a notice is dismissed (sc-128238)', () => {
    const unlinked = (id: string, title: string, more: Record<string, unknown> = {}) =>
      item(id, title, '2030-11-15T20:15:00+00:00', '2030-11-15', { courseNotice: true, ...more });
    const ONE = unlinked('it_one', 'Starters out');
    const TWO = unlinked('it_two', 'Mains go out');
    const THREE = unlinked('it_three', 'Cake', { place: 'Garden' });

    async function dismissing(shown: unknown[], gone: string, answer?: Answer) {
      await onSchedule({
        'GET /api/events/ev_1/schedule': () => json({ schedule: schedule(shown) }),
        [`DELETE /api/events/ev_1/schedule/items/${gone}/course-notice`]:
          answer ??
          (() =>
            json({
              schedule: schedule(
                (shown as { id: string }[]).map((one) =>
                  one.id === gone ? { ...one, courseNotice: false } : one,
                ),
              ),
              itemId: gone,
            })),
      });
      await screen.findAllByRole('button', { name: 'Dismiss' });
    }

    function dismissOn(title: string): HTMLElement {
      const notice = screen
        .getByText(`${title} is no longer linked to a course.`)
        .closest('.ro-unlinked');
      const button = within(notice as HTMLElement).getByRole('button', { name: 'Dismiss' });
      button.focus();
      fireEvent.click(button);
      return button;
    }

    it('lands on the notice that was under it, read as its two lines, its Dismiss next', async () => {
      await dismissing([ONE, TWO, THREE], 'it_two');
      dismissOn('Mains go out');

      await waitFor(() =>
        expect(document.activeElement?.textContent).toBe(
          'Cake is no longer linked to a course.Its course was removed from the menu. The item keeps its title and time.',
        ),
      );
      const landed = document.activeElement as HTMLElement;
      expect(landed.hasAttribute('data-notice-landing')).toBe(true);
      expect(landed.nextElementSibling?.textContent).toBe('Dismiss');
      expect(screen.queryByText('Mains go out is no longer linked to a course.')).toBeNull();
    });

    it('lands on the first place’s name below the lowest, and leaves the one above', async () => {
      await dismissing([ONE, TWO], 'it_two');
      dismissOn('Mains go out');

      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Main' })),
      );
      expect(document.activeElement?.hasAttribute('data-notice-landing')).toBe(true);
      expect(screen.getByText('Starters out is no longer linked to a course.')).toBeDefined();
    });

    it('lands on the place picker where it stands in for the place names', async () => {
      Object.defineProperty(HTMLElement.prototype, 'checkVisibility', {
        configurable: true,
        value(this: HTMLElement) {
          return this.id === 'ro-picker';
        },
      });
      try {
        await dismissing([ONE, PHOTOS, THREE], 'it_three');
        dismissOn('Cake');

        const picker = screen.getByRole('button', { name: /^Place: / });
        await waitFor(() => expect(document.activeElement).toBe(picker));
        expect(picker.hasAttribute('data-control-landing')).toBe(true);
        expect(picker.hasAttribute('data-notice-landing')).toBe(false);
        expect(picker.tabIndex).toBe(0);

        fireEvent.click(picker);
        expect(picker.getAttribute('aria-expanded')).toBe('true');
        expect(picker.hasAttribute('data-control-landing')).toBe(true);

        picker.blur();
        expect(picker.hasAttribute('data-control-landing')).toBe(false);
      } finally {
        Reflect.deleteProperty(HTMLElement.prototype, 'checkVisibility');
      }
    });

    it('lands on Nothing scheduled yet on a day with no items', async () => {
      await dismissing([ONE], 'it_one');
      fireEvent.click(screen.getAllByRole('tab')[1] as HTMLElement);
      await screen.findByRole('heading', { name: 'Nothing scheduled yet' });
      dismissOn('Starters out');

      await waitFor(() =>
        expect(document.activeElement).toBe(
          screen.getByRole('heading', { name: 'Nothing scheduled yet' }),
        ),
      );
    });

    it('moves no focus while the dismissal is on its way, nor when it fails', async () => {
      let answer: (response: Response) => void = () => undefined;
      await dismissing([ONE, TWO], 'it_one', () => new Promise((resolve) => (answer = resolve)));
      const button = dismissOn('Starters out');

      expect(document.activeElement).toBe(button);
      await act(async () => answer(problem('server_error', 500)));

      expect(screen.getByText('Starters out is no longer linked to a course.')).toBeDefined();
      expect(document.activeElement).toBe(button);
    });
  });

  describe('a Dismiss that does not go through (sc-128276)', () => {
    const ONE = item('it_one', 'Starters out', '2030-11-15T19:15:00+00:00', '2030-11-15', {
      courseNotice: true,
    });
    const TWO = item('it_two', 'Mains go out', '2030-11-15T20:15:00+00:00', '2030-11-15', {
      courseNotice: true,
    });
    const OFFLINE: Answer = () => Promise.reject(new TypeError('Failed to fetch'));
    const REFUSED: Answer = () => problem('server_error', 500);

    async function failing(shown: unknown[], answers: Record<string, Answer>) {
      await onSchedule({
        'GET /api/events/ev_1/schedule': () => json({ schedule: schedule(shown) }),
        ...answers,
      });
      await screen.findAllByRole('button', { name: 'Dismiss' });
    }

    const noticeOf = (title: string) =>
      screen.getByText(`${title} is no longer linked to a course.`).closest('.ro-unlinked');

    function dismissOn(title: string): HTMLElement {
      const button = within(noticeOf(title) as HTMLElement).getByRole('button', {
        name: 'Dismiss',
      });
      button.focus();
      fireEvent.click(button);
      return button;
    }

    it('says so under the notice with no connection, as an alert, focus kept on Dismiss', async () => {
      await failing([ONE], {
        'DELETE /api/events/ev_1/schedule/items/it_one/course-notice': OFFLINE,
      });
      const button = dismissOn('Starters out');

      const line = await screen.findByRole('alert');
      expect(line.textContent).toBe('Not dismissed. Check your connection and try again.');
      expect(noticeOf('Starters out')?.contains(line)).toBe(true);
      expect(line.closest('.ro-unlinked-words')).not.toBeNull();
      expect(noticeOf('Starters out')?.getAttribute('aria-atomic')).toBe('false');
      expect(document.activeElement).toBe(button);
      expect(screen.queryByText(/^Not saved/)).toBeNull();
    });

    it('says to try again in a moment when the server refuses it', async () => {
      await failing([ONE], {
        'DELETE /api/events/ev_1/schedule/items/it_one/course-notice': REFUSED,
      });
      const button = dismissOn('Starters out');

      expect((await screen.findByRole('alert')).textContent).toBe(
        'Not dismissed. Try again in a moment.',
      );
      expect(screen.getByText('Starters out is no longer linked to a course.')).toBeDefined();
      expect(document.activeElement).toBe(button);
    });

    it('ends the notice and its line together once a press goes through', async () => {
      let fails = true;
      await failing([ONE], {
        'DELETE /api/events/ev_1/schedule/items/it_one/course-notice': () =>
          fails
            ? problem('server_error', 500)
            : json({ schedule: schedule([{ ...ONE, courseNotice: false }]), itemId: 'it_one' }),
      });
      dismissOn('Starters out');
      await screen.findByText('Not dismissed. Try again in a moment.');
      fails = false;
      dismissOn('Starters out');

      await waitFor(() =>
        expect(screen.queryByText('Starters out is no longer linked to a course.')).toBeNull(),
      );
      expect(screen.queryByText(/^Not dismissed/)).toBeNull();
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Main' })),
      );
    });

    it('shows the line under the notice whose Dismiss failed, and only there', async () => {
      await failing([ONE, TWO], {
        'DELETE /api/events/ev_1/schedule/items/it_two/course-notice': OFFLINE,
      });
      dismissOn('Mains go out');

      const line = await screen.findByRole('alert');
      expect(noticeOf('Mains go out')?.contains(line)).toBe(true);
      expect(noticeOf('Starters out')?.querySelector('.ro-not-dismissed')).toBeNull();
      expect(screen.getAllByText(/^Not dismissed/)).toHaveLength(1);
    });

    it('keeps a failed line under its notice when another notice is dismissed', async () => {
      await failing([ONE, TWO], {
        'DELETE /api/events/ev_1/schedule/items/it_one/course-notice': OFFLINE,
        'DELETE /api/events/ev_1/schedule/items/it_two/course-notice': () =>
          json({
            schedule: schedule([ONE, { ...TWO, courseNotice: false }]),
            itemId: 'it_two',
          }),
      });
      dismissOn('Starters out');
      await screen.findByText('Not dismissed. Check your connection and try again.');
      dismissOn('Mains go out');

      await waitFor(() =>
        expect(screen.queryByText('Mains go out is no longer linked to a course.')).toBeNull(),
      );
      const line = screen.getByText('Not dismissed. Check your connection and try again.');
      expect(noticeOf('Starters out')?.contains(line)).toBe(true);
    });

    it('keeps each failed line under its own notice, the first not read again', async () => {
      await failing([ONE, TWO], {
        'DELETE /api/events/ev_1/schedule/items/it_two/course-notice': REFUSED,
        'DELETE /api/events/ev_1/schedule/items/it_one/course-notice': OFFLINE,
      });
      dismissOn('Mains go out');
      const first = await screen.findByText('Not dismissed. Try again in a moment.');
      const button = dismissOn('Starters out');

      const second = await screen.findByText('Not dismissed. Check your connection and try again.');
      expect(noticeOf('Starters out')?.contains(second)).toBe(true);
      expect(noticeOf('Mains go out')?.contains(first)).toBe(true);
      expect(screen.getByText('Not dismissed. Try again in a moment.')).toBe(first);
      expect(screen.getAllByRole('alert')).toHaveLength(2);
      expect(document.activeElement).toBe(button);
    });

    it('replaces only the pressed notice’s line on a repeat failure, as a new line', async () => {
      let why: Answer = REFUSED;
      await failing([ONE, TWO], {
        'DELETE /api/events/ev_1/schedule/items/it_two/course-notice': (body, init) =>
          why(body, init),
        'DELETE /api/events/ev_1/schedule/items/it_one/course-notice': OFFLINE,
      });
      dismissOn('Mains go out');
      const first = await screen.findByText('Not dismissed. Try again in a moment.');
      dismissOn('Starters out');
      const other = await screen.findByText('Not dismissed. Check your connection and try again.');

      dismissOn('Mains go out');
      await waitFor(() =>
        expect(screen.getByText('Not dismissed. Try again in a moment.')).not.toBe(first),
      );
      expect(noticeOf('Mains go out')?.querySelectorAll('.ro-not-dismissed')).toHaveLength(1);
      expect(screen.getByText('Not dismissed. Check your connection and try again.')).toBe(other);

      why = OFFLINE;
      dismissOn('Mains go out');
      await waitFor(() =>
        expect(noticeOf('Mains go out')?.textContent).toContain(
          'Not dismissed. Check your connection and try again.',
        ),
      );
      expect(noticeOf('Mains go out')?.querySelectorAll('.ro-not-dismissed')).toHaveLength(1);
      expect(noticeOf('Starters out')?.querySelector('.ro-not-dismissed')).toBe(other);
    });

    it('ends one notice and its line on a press that goes through, the other line kept', async () => {
      let fails = true;
      await failing([ONE, TWO], {
        'DELETE /api/events/ev_1/schedule/items/it_two/course-notice': () =>
          fails
            ? problem('server_error', 500)
            : json({
                schedule: schedule([ONE, { ...TWO, courseNotice: false }]),
                itemId: 'it_two',
              }),
        'DELETE /api/events/ev_1/schedule/items/it_one/course-notice': OFFLINE,
      });
      dismissOn('Mains go out');
      await screen.findByText('Not dismissed. Try again in a moment.');
      dismissOn('Starters out');
      const other = await screen.findByText('Not dismissed. Check your connection and try again.');
      fails = false;
      dismissOn('Mains go out');

      await waitFor(() =>
        expect(screen.queryByText('Mains go out is no longer linked to a course.')).toBeNull(),
      );
      expect(screen.queryByText('Not dismissed. Try again in a moment.')).toBeNull();
      expect(screen.getByText('Not dismissed. Check your connection and try again.')).toBe(other);
    });

    it('leaves an open item form saying nothing, with two dismissals failed', async () => {
      await failing([ONE, TWO, DRINKS], {
        'DELETE /api/events/ev_1/schedule/items/it_one/course-notice': OFFLINE,
        'DELETE /api/events/ev_1/schedule/items/it_two/course-notice': REFUSED,
      });
      fireEvent.click(screen.getByRole('button', { name: 'Welcome drinks' }));
      const form = (await screen.findByRole('button', { name: 'Save item' })).closest('.ro-panel');
      dismissOn('Mains go out');
      await screen.findByText('Not dismissed. Try again in a moment.');
      const button = dismissOn('Starters out');

      await screen.findByText('Not dismissed. Check your connection and try again.');
      expect(screen.getAllByRole('alert')).toHaveLength(2);
      expect(form?.textContent).not.toMatch(/Not dismissed/);
      expect(screen.queryByText(/^Not saved/)).toBeNull();
      expect(document.activeElement).toBe(button);
    });

    async function bothLinesThen(answers: Record<string, Answer>) {
      await failing([ONE, TWO], {
        'DELETE /api/events/ev_1/schedule/items/it_two/course-notice': REFUSED,
        'DELETE /api/events/ev_1/schedule/items/it_one/course-notice': OFFLINE,
        ...answers,
      });
      dismissOn('Mains go out');
      await screen.findByText('Not dismissed. Try again in a moment.');
      dismissOn('Starters out');
      return screen.findByText('Not dismissed. Check your connection and try again.');
    }

    it('ends a notice and its line when its item is saved, the other line kept', async () => {
      const other = await bothLinesThen({
        'PUT /api/events/ev_1/schedule/items/it_two': () =>
          json({
            schedule: schedule([ONE, { ...TWO, courseNotice: false }]),
            itemId: 'it_two',
          }),
      });
      fireEvent.click(screen.getByRole('button', { name: 'Mains go out' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Save item' }));

      await waitFor(() =>
        expect(screen.queryByText('Mains go out is no longer linked to a course.')).toBeNull(),
      );
      expect(screen.queryByText('Not dismissed. Try again in a moment.')).toBeNull();
      expect(screen.getByText('Not dismissed. Check your connection and try again.')).toBe(other);
      expect(noticeOf('Starters out')?.contains(other)).toBe(true);
    });

    it('ends a notice and its line when its item is deleted, the other line kept', async () => {
      const other = await bothLinesThen({
        'DELETE /api/events/ev_1/schedule/items/it_two': () => json({ schedule: schedule([ONE]) }),
      });
      fireEvent.click(screen.getByRole('button', { name: 'Mains go out' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Delete item…' }));
      fireEvent.click(screen.getByRole('button', { name: 'Delete item' }));

      await screen.findByText('Mains go out deleted.');
      expect(screen.queryByText('Mains go out is no longer linked to a course.')).toBeNull();
      expect(screen.queryByText('Not dismissed. Try again in a moment.')).toBeNull();
      expect(screen.getByText('Not dismissed. Check your connection and try again.')).toBe(other);
      expect(noticeOf('Starters out')?.contains(other)).toBe(true);
    });
  });

  it('shows no notice without run_of_show.manage', async () => {
    const notice = item('it_mains', 'Mains go out', '2030-11-15T20:15:00+00:00', '2030-11-15', {
      courseNotice: true,
    });
    await onSchedule(
      { 'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([notice]) }) },
      ['events.read', 'run_of_show.read'],
    );

    await screen.findByText('Mains go out');
    expect(screen.queryByText(/no longer linked/)).toBeNull();
  });
});

describe('Move on the Schedule (sc-3894)', () => {
  const at = (time: string) => `2030-11-15T${time}:00+00:00`;
  const DAY = '2030-11-15';
  const WELCOME = item('it_welcome', 'Welcome drinks', at('18:00'), DAY, { lengthMinutes: 120 });
  const DINNER = item('it_dinner', 'Dinner', at('20:00'), DAY, { lengthMinutes: 60 });
  const DANCE = item('it_dance', 'First dance', at('21:00'), DAY, {
    lengthMinutes: 30,
    fixedTime: true,
  });
  const SPEECHES = item('it_speech', 'Speeches', at('21:30'), DAY, { lengthMinutes: 45 });
  const TRACK = [WELCOME, DINNER, DANCE, SPEECHES];
  const MOVED = [
    WELCOME,
    { ...DINNER, startsAt: at('21:15'), version: 2 },
    DANCE,
    { ...SPEECHES, startsAt: at('20:30'), version: 2 },
  ];
  const UNDO = [
    { id: 'it_dinner', version: 2, startsAt: '2030-11-15T20:00', tieOrder: 0 },
    { id: 'it_speech', version: 2, startsAt: '2030-11-15T21:30', tieOrder: 0 },
  ];
  const MOVES = 'POST /api/events/ev_1/schedule/items/it_dinner/moves';
  const UNDOES = 'POST /api/events/ev_1/schedule/moves/undo';
  const dialog = (title = 'Dinner') => screen.getByRole('dialog', { name: `Move ${title}` });
  const cells = () =>
    within(screen.getByRole('table', { name: 'Main' }))
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.querySelector('.ro-handle')?.textContent ?? '');
  const movedAnswer = () => json({ schedule: schedule(MOVED), moved: 2, undo: UNDO });

  async function toTheEnd(answers: Record<string, Answer> = {}) {
    const sent = await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule(TRACK) }),
      ...answers,
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Move Dinner' }));
    fireEvent.click(within(dialog()).getByRole('button', { name: 'To the end' }));

    return sent;
  }

  it('starts each row with Move, the button that is also its handle', async () => {
    await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule(TRACK) }),
    });

    const grip = await screen.findByRole('button', { name: 'Move Dinner' });
    expect(grip.textContent).toBe('Move');
    expect(grip.getAttribute('draggable')).toBe('true');
    expect(grip.closest('td')?.classList.contains('ro-handle')).toBe(true);
    expect(cells()).toEqual(['Move', 'Move', 'Move', 'Move']);
  });

  it('shows Done, Now and Skipped where Move would be, and leaves a row with no place empty', async () => {
    await onSchedule({
      'GET /api/events/ev_1/schedule': () =>
        json({
          schedule: schedule([
            { ...WELCOME, startedAt: at('18:00'), endedAt: at('20:00') },
            { ...DINNER, startedAt: at('20:01') },
            { ...DANCE, skipped: true },
            SPEECHES,
          ]),
        }),
    });

    await screen.findByRole('table', { name: 'Main' });
    expect(cells()).toEqual(['Done', 'Now', 'Skipped', '']);
    expect([...document.querySelectorAll('.ro-mark')].map((one) => one.className)).toEqual([
      'ro-mark is-done',
      'ro-mark is-running',
      'ro-mark is-skipped',
    ]);
    expect(screen.queryByRole('button', { name: /^Move / })).toBeNull();
  });

  it('has no Move column without run_of_show.manage', async () => {
    await onSchedule(
      { 'GET /api/events/ev_1/schedule': () => json({ schedule: schedule(TRACK) }) },
      OWNER_PERMISSIONS.filter((one) => one !== 'run_of_show.manage'),
    );

    const main = await screen.findByRole('table', { name: 'Main' });
    expect(
      within(main)
        .getAllByRole('columnheader')
        .map((one) => one.textContent),
    ).toEqual(['Starts', 'Lasts', 'Item', 'Owner']);
    expect(screen.queryByRole('button', { name: /^Move / })).toBeNull();
  });

  it('offers the places on the item’s own track, and choosing one changes nothing', async () => {
    const sent = await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule(TRACK) }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Move Dinner' }));

    expect(
      within(dialog())
        .getAllByRole('listitem')
        .map((one) => one.textContent),
    ).toEqual(['To the start', 'After First dance', 'To the end']);
    fireEvent.click(within(dialog()).getByRole('button', { name: 'To the end' }));
    expect(sent.some(({ line }) => line.endsWith('/moves'))).toBe(false);
  });

  it('lists every changed time by its new start, never a fixed-time item, with Cancel · Esc then Move', async () => {
    await toTheEnd();

    expect(within(dialog()).getByText('Moves 2 items:')).toBeDefined();
    expect(
      within(dialog())
        .getAllByText(/, \d\d:\d\d to \d\d:\d\d$/)
        .map((one) => one.textContent),
    ).toEqual(['Speeches, 21:30 to 20:30', 'Dinner, 20:00 to 21:15']);
    expect(within(dialog()).queryByText(/^First dance,/)).toBeNull();
    expect(
      within(dialog())
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Cancel · Esc', 'Move']);
  });

  it('flags the fixed-time item the moved times run into', async () => {
    await toTheEnd();

    expect(
      within(dialog()).getByText('Speeches would run into First dance at 21:00'),
    ).toBeDefined();
  });

  it('closes on Escape, changing nothing, back on its Move', async () => {
    const sent = await toTheEnd();
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(document.activeElement?.id).toBe('ro-grip-it_dinner'));
    expect(sent.some(({ line }) => line.endsWith('/moves'))).toBe(false);
  });

  it('opens the dialog with the place a dragged row is dropped on', async () => {
    await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule(TRACK) }),
    });
    const transfer = { setData: () => undefined, effectAllowed: '', dropEffect: '' };
    fireEvent.dragStart(await screen.findByRole('button', { name: 'Move Dinner' }), {
      dataTransfer: transfer,
    });
    const last = screen.getByText('Speeches').closest('tr') as HTMLElement;
    fireEvent.dragOver(last, { dataTransfer: transfer });

    expect(last.classList.contains('is-drop')).toBe(true);
    expect(within(last).getByText('To the end')).toBeDefined();
    fireEvent.drop(last, { dataTransfer: transfer });
    expect(within(dialog()).getByText('To the end')).toBeDefined();
    expect(within(dialog()).getByText('Moves 2 items:')).toBeDefined();
  });

  it('applies the place with the versions the list was worked out from, and offers Undo for 10 seconds', async () => {
    const sent = await toTheEnd({ [MOVES]: movedAnswer });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
    });

    expect(sent.find(({ line }) => line === MOVES)?.body).toEqual({
      to: 'end',
      seen: [
        { id: 'it_welcome', version: 1 },
        { id: 'it_dinner', version: 1 },
        { id: 'it_dance', version: 1 },
        { id: 'it_speech', version: 1 },
      ],
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    const toast = await screen.findByText('2 items moved.');
    expect(toast.closest('[role="status"]')?.textContent).toContain('Undo is open for 10 seconds.');
    expect(screen.getByText('10 s')).toBeDefined();
    expect(screen.getByRole('table', { name: 'Main' }).textContent).toContain('21:15');
  });

  it('sends the move’s undo back whole and says every time is back', async () => {
    const sent = await toTheEnd({
      [MOVES]: movedAnswer,
      [UNDOES]: () => json({ schedule: schedule(TRACK) }),
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
    });
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    });

    expect(sent.find(({ line }) => line === UNDOES)?.body).toEqual({ undo: UNDO });
    expect(await screen.findByText('Move undone. Every time is back as it was.')).toBeDefined();
  });

  it('says Undo restored nothing when an item changed after the move', async () => {
    await toTheEnd({
      [MOVES]: movedAnswer,
      [UNDOES]: () => problem('move_undo_stale', 409, { changedItem: 'it_speech' }),
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
    });
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    });

    const alert = await screen.findByText(
      'Not undone. Speeches changed after the move, so the move stands.',
    );
    await waitFor(() => expect(document.activeElement).toBe(alert));
  });

  describe('while the hub moves the items', () => {
    const before = config();

    beforeEach(() => {
      __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
      StubSource.made = [];
      vi.stubGlobal('EventSource', StubSource);
    });

    afterEach(() => {
      __setConfig(before);
      vi.unstubAllGlobals();
    });

    const hub = () =>
      json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() });
    const scheduled = () => StubSource.made.filter((one) => one.url.includes('schedule'));

    it('keeps the step pressed when the hub brings the host’s own move before its answer', async () => {
      let answer: (response: Response) => void = () => undefined;
      const sent = await toTheEnd({
        'POST /api/events/ev_1/schedule/subscriptions': hub,
        [MOVES]: () => new Promise<Response>((done) => (answer = done)),
      });
      await waitFor(() => expect(scheduled()).toHaveLength(1));
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
      await waitFor(() => expect(sent.some(({ line }) => line === MOVES)).toBe(true));
      scheduled()[0]!.publish(schedule(MOVED));

      expect(within(dialog()).queryByRole('alert')).toBeNull();
      expect(within(dialog()).getByText('Moves 2 items:')).toBeDefined();

      await act(async () => answer(await movedAnswer()));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('leaves another item’s Move alone when the hub brings a move cancelled while it was pressed', async () => {
      let answer: (response: Response) => void = () => undefined;
      const sent = await toTheEnd({
        'POST /api/events/ev_1/schedule/subscriptions': hub,
        [MOVES]: () => new Promise<Response>((done) => (answer = done)),
      });
      await waitFor(() => expect(scheduled()).toHaveLength(1));
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
      await waitFor(() => expect(sent.some(({ line }) => line === MOVES)).toBe(true));
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel · Esc' }));
      scheduled()[0]!.publish(schedule(MOVED));
      fireEvent.click(await screen.findByRole('button', { name: 'Move Speeches' }));

      expect(within(dialog('Speeches')).queryByRole('alert')).toBeNull();

      await act(async () => answer(await movedAnswer()));

      expect(within(dialog('Speeches')).queryByRole('alert')).toBeNull();
      expect(await screen.findByText('2 items moved.')).toBeDefined();
    });

    it('shows the amber line when the hub changes the track while the list is open', async () => {
      await toTheEnd({ 'POST /api/events/ev_1/schedule/subscriptions': hub });
      await waitFor(() => expect(scheduled()).toHaveLength(1));
      scheduled()[0]!.publish(
        schedule([WELCOME, DINNER, DANCE, { ...SPEECHES, lengthMinutes: 60, version: 2 }]),
      );

      expect(within(dialog()).getByRole('alert').textContent).toBe(
        'Someone changed the schedule after this list was shown. Nothing was moved. This is what moves now.',
      );
    });

    it('says no place is left, on the amber line, when the hub takes the last place away', async () => {
      await toTheEnd({ 'POST /api/events/ev_1/schedule/subscriptions': hub });
      await waitFor(() => expect(scheduled()).toHaveLength(1));
      scheduled()[0]!.publish(
        schedule([WELCOME, DINNER, DANCE, { ...SPEECHES, startedAt: at('21:30'), version: 2 }]),
      );

      expect(within(dialog()).getByRole('alert').textContent).toBe(
        'Someone changed the schedule after this list was shown. Nothing was moved. These are the places now.',
      );
      expect(within(dialog()).getByText('No place is left for it now.')).toBeDefined();
    });

    it('keeps Move open on the amber line when the hub deletes its item, and Cancel lands on the next item', async () => {
      await toTheEnd({ 'POST /api/events/ev_1/schedule/subscriptions': hub });
      await waitFor(() => expect(scheduled()).toHaveLength(1));
      scheduled()[0]!.publish(schedule([WELCOME, DANCE, SPEECHES]));

      const line = within(dialog()).getByRole('alert');
      expect(line.textContent).toBe('Dinner was deleted after Move was opened. Nothing was moved.');
      await waitFor(() => expect(document.activeElement).toBe(line));
      expect(within(dialog()).queryByRole('button', { name: 'Move' })).toBeNull();

      fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel · Esc' }));

      expect(screen.queryByRole('dialog')).toBeNull();
      await waitFor(() =>
        expect(document.activeElement).toBe(document.getElementById('ro-open-it_dance')),
      );
    });

    it('lands on the page title when the deleted item was its track’s only one', async () => {
      await onSchedule({
        'GET /api/events/ev_1/schedule': () => json({ schedule: schedule(TRACK) }),
        'POST /api/events/ev_1/schedule/subscriptions': hub,
      });
      fireEvent.click(await screen.findByRole('button', { name: 'Move Dinner' }));
      await waitFor(() => expect(scheduled()).toHaveLength(1));
      scheduled()[0]!.publish(schedule([]));
      fireEvent.keyDown(dialog(), { key: 'Escape' });

      await waitFor(() =>
        expect(document.activeElement).toBe(document.getElementById('ro-page-title')),
      );
    });
  });

  it('on a 412 whose schedule no longer has the item, says it was deleted with Cancel · Esc only', async () => {
    await toTheEnd({
      [MOVES]: () =>
        problem('precondition_failed', 412, { schedule: schedule([WELCOME, DANCE, SPEECHES]) }),
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
    });

    expect(within(dialog()).getByRole('alert').textContent).toBe(
      'Dinner was deleted after Move was opened. Nothing was moved.',
    );
    expect(
      within(dialog())
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Cancel · Esc']);
  });

  it('on a 404, reads the schedule again and says the item was deleted', async () => {
    let gone = false;
    await toTheEnd({
      'GET /api/events/ev_1/schedule': () =>
        json({ schedule: schedule(gone ? [WELCOME, DANCE, SPEECHES] : TRACK) }),
      [MOVES]: () => {
        gone = true;
        return problem('not_found', 404);
      },
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
    });

    expect((await within(dialog()).findByRole('alert')).textContent).toBe(
      'Dinner was deleted after Move was opened. Nothing was moved.',
    );
  });

  it('on a 412, says nothing was moved and lists what moves now', async () => {
    const longer = { ...SPEECHES, lengthMinutes: 60, version: 2 };
    await toTheEnd({
      [MOVES]: () =>
        problem('precondition_failed', 412, {
          schedule: schedule([WELCOME, DINNER, DANCE, longer]),
        }),
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
    });

    expect(within(dialog()).getByRole('alert').textContent).toBe(
      'Someone changed the schedule after this list was shown. Nothing was moved. This is what moves now.',
    );
    expect(within(dialog()).getByText('Dinner, 20:00 to 21:30')).toBeDefined();
    expect(within(dialog()).getByRole('button', { name: 'Move' })).toBeDefined();
  });

  it('on a 412 that renamed the item, heads Move with its new title', async () => {
    await toTheEnd({
      [MOVES]: () =>
        problem('precondition_failed', 412, {
          schedule: schedule([
            WELCOME,
            { ...DINNER, title: 'Supper', version: 2 },
            DANCE,
            SPEECHES,
          ]),
        }),
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
    });

    expect(within(dialog('Supper')).getByRole('heading', { name: 'Move Supper' })).toBeDefined();
  });

  it('on a 412 that took the place away, shows the places now under the amber line, on the first', async () => {
    await toTheEnd({
      [MOVES]: () => problem('precondition_failed', 412, { schedule: schedule([WELCOME, DINNER]) }),
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
    });

    expect(within(dialog()).getByRole('alert').textContent).toBe(
      'Someone changed the schedule after this list was shown. Nothing was moved. These are the places now.',
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(dialog()).getByRole('button', { name: 'To the start' }),
      ),
    );
  });

  it('on a 409 that left no place, says so with Cancel · Esc only, on the amber line', async () => {
    let started = false;
    await toTheEnd({
      'GET /api/events/ev_1/schedule': () =>
        json({
          schedule: schedule(
            started ? [WELCOME, DINNER, DANCE, { ...SPEECHES, startedAt: at('21:30') }] : TRACK,
          ),
        }),
      [MOVES]: () => {
        started = true;
        return problem('place_not_offered', 409);
      },
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
    });

    const line = await within(dialog()).findByRole('alert');
    expect(line.textContent).toBe(
      'Someone changed the schedule after this list was shown. Nothing was moved. These are the places now.',
    );
    expect(within(dialog()).getByText('No place is left for it now.')).toBeDefined();
    expect(
      within(dialog())
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Cancel · Esc']);
    await waitFor(() => expect(document.activeElement).toBe(line));
  });

  it('keeps a Move cancelled while it was pressed closed when the request then fails', async () => {
    let fail: (why: Error) => void = () => undefined;
    const sent = await toTheEnd({
      [MOVES]: () => new Promise<Response>((_, refuse) => (fail = refuse)),
    });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
    await waitFor(() => expect(sent.some(({ line }) => line === MOVES)).toBe(true));
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel · Esc' }));

    await act(async () => fail(new TypeError('Failed to fetch')));

    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('lets a delete’s toast replace the move’s, which does not come back', async () => {
    await toTheEnd({
      [MOVES]: movedAnswer,
      'DELETE /api/events/ev_1/schedule/items/it_welcome': () =>
        json({ schedule: schedule(MOVED.slice(1)) }),
      'POST /api/events/ev_1/schedule/items': () =>
        json({ schedule: schedule([WELCOME, ...MOVED.slice(1)]), itemId: 'it_welcome' }, 201),
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
    });
    expect(await screen.findByText('2 items moved.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Welcome drinks' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete item…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete item' }));

    expect(await screen.findByText('Welcome drinks deleted.')).toBeDefined();
    expect(screen.queryByText('2 items moved.')).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    });

    expect(screen.queryByText('Welcome drinks deleted.')).toBeNull();
    expect(screen.queryByText('2 items moved.')).toBeNull();
  });

  it('lets a move’s toast replace a delete’s, which does not come back', async () => {
    await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule(TRACK) }),
      'DELETE /api/events/ev_1/schedule/items/it_welcome': () =>
        json({ schedule: schedule(TRACK.slice(1)) }),
      [MOVES]: () => json({ schedule: schedule(MOVED.slice(1)), moved: 2, undo: UNDO }),
      [UNDOES]: () => json({ schedule: schedule(TRACK.slice(1)) }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Welcome drinks' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete item…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete item' }));
    expect(await screen.findByText('Welcome drinks deleted.')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Move Dinner' }));
    fireEvent.click(within(dialog()).getByRole('button', { name: 'To the end' }));
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
    });

    expect(await screen.findByText('2 items moved.')).toBeDefined();
    expect(screen.queryByText('Welcome drinks deleted.')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Undo' })).toHaveLength(1);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    });

    expect(await screen.findByText('Move undone. Every time is back as it was.')).toBeDefined();
    expect(screen.queryByText('Welcome drinks deleted.')).toBeNull();
  });

  it('keeps the list when Move never reaches the API, and Move tries again', async () => {
    let tries = 0;
    await toTheEnd({
      [MOVES]: () =>
        ++tries === 1 ? Promise.reject(new TypeError('Failed to fetch')) : movedAnswer(),
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
    });

    expect(within(dialog()).getByRole('alert').textContent).toBe(
      'Not moved. Check your connection and try again.',
    );
    expect(within(dialog()).getByText('Dinner, 20:00 to 21:15')).toBeDefined();
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
    });

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByText('2 items moved.')).toBeDefined();
  });

  it('offers a place that changes only the order, saying No times change.', async () => {
    const toast = item('it_toast', 'Toast', at('21:00'), DAY, { lengthMinutes: 0 });
    await onSchedule({
      'GET /api/events/ev_1/schedule': () =>
        json({ schedule: schedule([WELCOME, DINNER, DANCE, toast, SPEECHES]) }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Move Toast' }));
    fireEvent.click(within(dialog('Toast')).getByRole('button', { name: 'After Dinner' }));

    expect(within(dialog('Toast')).getByText('No times change.')).toBeDefined();
    expect(within(dialog('Toast')).queryByRole('list')).toBeNull();
    expect(within(dialog('Toast')).getByRole('button', { name: 'Move' })).toBeDefined();
  });

  it('names an item deleted after the move from the move’s own list', async () => {
    let deleted = false;
    await toTheEnd({
      'GET /api/events/ev_1/schedule': () =>
        json({ schedule: schedule(deleted ? [WELCOME, DINNER, DANCE] : TRACK) }),
      [MOVES]: movedAnswer,
      [UNDOES]: () => {
        deleted = true;
        return problem('move_undo_stale', 409, { changedItem: 'it_speech' });
      },
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
    });
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    });

    expect(
      await screen.findByText(
        'Not undone. Speeches was deleted after the move, so the move stands.',
      ),
    ).toBeDefined();
  });

  it('keeps Undo when it never reaches the API, so the next press tries again', async () => {
    let tries = 0;
    const sent = await toTheEnd({
      [MOVES]: movedAnswer,
      [UNDOES]: () =>
        ++tries === 1
          ? Promise.reject(new TypeError('Failed to fetch'))
          : json({ schedule: schedule(TRACK) }),
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
    });
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    });

    expect(
      await screen.findByText('Not undone. Check your connection and try again.'),
    ).toBeDefined();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    });

    expect(sent.filter(({ line }) => line === UNDOES)).toHaveLength(2);
    expect(await screen.findByText('Move undone. Every time is back as it was.')).toBeDefined();
  });

  it('refuses a place that would start an item outside the event’s times, naming it, with Cancel · Esc only', async () => {
    await onSchedule({
      'GET /api/events/ev_1/schedule': () =>
        json({ schedule: schedule(TRACK, { latest: at('21:00') }) }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Move Dinner' }));
    fireEvent.click(within(dialog()).getByRole('button', { name: 'After First dance' }));

    const refusal = within(dialog()).getByRole('alert');
    expect(refusal.textContent).toContain(
      'Not moved. 1 item would start outside the event’s times:',
    );
    expect(within(refusal).getByText('Dinner, 20:00 to 21:30')).toBeDefined();
    expect(refusal.textContent).toMatch(
      /Starts have to be between .+ and .+, and before 05:00 the next morning\. Nothing was moved\./,
    );
    expect(
      within(dialog())
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Cancel · Esc']);
  });

  it('shows the API’s 422 the same way', async () => {
    await toTheEnd({
      [MOVES]: () =>
        problem('move_outside', 422, {
          movedOutside: [{ id: 'it_dinner', title: 'Dinner', startsAt: '2030-11-16T05:15' }],
        }),
    });
    await act(async () => {
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Move' }));
    });

    const refusal = within(dialog()).getByRole('alert');
    expect(within(refusal).getByText('Dinner, 20:00 to 05:15')).toBeDefined();
    expect(within(dialog()).queryByRole('button', { name: 'Move' })).toBeNull();
  });

  it('still changes only the one item when its time is edited by hand', async () => {
    const sent = await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule(TRACK) }),
      'PUT /api/events/ev_1/schedule/items/it_dinner': () =>
        json({
          schedule: schedule([WELCOME, { ...DINNER, startsAt: at('20:30') }, DANCE, SPEECHES]),
          itemId: 'it_dinner',
        }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Dinner' }));
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '20:30' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save item' }));
    });

    const writes = sent.filter(({ line }) => !line.startsWith('GET') && !line.includes('menu'));
    expect(writes.map(({ line }) => line)).toEqual([
      'PUT /api/events/ev_1/schedule/items/it_dinner',
    ]);
    expect(writes[0]?.body).toMatchObject({ startsAt: '2030-11-15T20:30' });
  });
});

describe('The Schedule once the event’s staffing is erased (sc-206777)', () => {
  it('shows a role by itself, and nothing where none was saved', async () => {
    const role = { ...DRINKS, ownerName: null };
    await onSchedule({
      'GET /api/events/ev_1/schedule': () =>
        json({ schedule: schedule([role, PHOTOS], { staffingErased: true }) }),
    });

    const ownerOf = async (title: string) =>
      (await screen.findByRole('button', { name: title }))
        .closest('tr')
        ?.querySelector('td.ro-owner')?.textContent;
    expect(await ownerOf('Welcome drinks')).toBe('Venue');
    expect(await ownerOf('Photos')).toBe('');
    expect(screen.getAllByRole('columnheader', { name: 'Role' }).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/no owner/iu);
  });

  it('leaves an item open to edit, with nobody to name', async () => {
    await onSchedule({
      'GET /api/events/ev_1/schedule': () =>
        json({ schedule: schedule([{ ...DRINKS, ownerName: null }], { staffingErased: true }) }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Welcome drinks' }));

    expect(await screen.findByLabelText(/^Role/u)).toBeDefined();
    expect(screen.queryByLabelText(/^Owner/u)).toBeNull();
  });

  it('refuses an owner saved from a stale page, then edits the title alone (sc-210538)', async () => {
    let gone = false;
    const nobody = { ...DRINKS, ownerName: null };
    const sent = await onSchedule({
      'GET /api/events/ev_1/schedule': () =>
        json({
          schedule: gone
            ? schedule([nobody, PHOTOS], { staffingErased: true })
            : schedule([DRINKS, PHOTOS]),
        }),
      'PUT /api/events/ev_1/schedule/items/it_drinks': (body) => {
        const named = (body as { ownerName: string | null }).ownerName != null;
        gone = true;

        return named
          ? problem('staffing_erased', 409)
          : json({
              schedule: schedule([{ ...nobody, title: 'Toasts' }, PHOTOS], {
                staffingErased: true,
              }),
              itemId: 'it_drinks',
            });
      },
    });
    const retitle = (title: string) => {
      fireEvent.change(document.getElementById('ro-title') as HTMLElement, {
        target: { value: title },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Save item' }));
    };

    fireEvent.click(await screen.findByRole('button', { name: 'Welcome drinks' }));
    fireEvent.change(document.getElementById('ro-owner') as HTMLElement, {
      target: { value: 'Bisi Adeleke' },
    });
    retitle('Speeches and toasts');

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Not saved. This event’s staff details were erased.');
    expect(document.activeElement).toBe(alert);
    const form = screen.getByRole('complementary', { name: 'Edit item' });
    expect(form.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(form.textContent).not.toMatch(/Bisi|Ebele|Speeches/u);
    expect(document.querySelectorAll('.ro-top button, .ro-tables table button')).toHaveLength(0);
    const closes = within(form).getAllByRole('button', { name: 'Close' });
    expect(within(form).getAllByRole('button')).toEqual(closes);
    fireEvent.click(closes.at(-1) as HTMLElement);

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })),
    );
    expect(document.body.textContent).not.toMatch(/Ebele|Bisi|Speeches/u);

    fireEvent.click(screen.getByRole('button', { name: 'Welcome drinks' }));
    expect(document.getElementById('ro-owner')).toBeNull();
    retitle('Toasts');
    expect(await screen.findByRole('button', { name: 'Toasts' })).toBeDefined();
    expect(sent.filter((one) => one.line.startsWith('PUT'))).toHaveLength(2);
  });
});

describe('The item table at 320 px (sc-216033)', () => {
  it('marks only the start after midnight as the next day’s, with its weekday', async () => {
    await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS, LATE]) }),
    });

    await screen.findByRole('table', { name: 'Main' });
    const marked = [...document.querySelectorAll('.is-next-day')];
    expect(marked.map((one) => one.textContent)).toEqual(['Sat 00:30']);
    expect(document.querySelector('.is-long')).toBeNull();
  });

  it.each([
    ['pt', 'pt-PT', ['sábado 00:30']],
    ['pt', 'pt-BR', []],
    ['fr', 'fr-FR', []],
    ['fr', 'fr-CA', ['18\u00a0h\u00a000', 'sam. 00\u00a0h\u00a030']],
  ])('gives a long start its room, in %s on a %s browser', async (language, browser, long) => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue(browser);
    await setLanguage(language);
    try {
      await onSchedule({
        'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS, LATE]) }),
      });

      await waitFor(() => expect(document.querySelector('.is-next-day')).not.toBeNull());
      const marked = [...document.querySelectorAll('.is-long')];
      expect(marked.map((one) => one.textContent)).toEqual(long);
    } finally {
      await setLanguage('en');
    }
  });

  const folded = mediaBlock(
    '(width <= 720px)',
    SCHEDULE_CSS.slice(SCHEDULE_CSS.lastIndexOf('@media (width <= 720px)')),
  );
  const small = mediaBlock('(width <= 24rem)', SCHEDULE_CSS);

  it('wraps a pill between words, and takes the columns beside Item from a word’s cap', () => {
    expect(cssRule('.ro-pill', folded)).toContain('white-space: normal');
    expect(cssRule('.ro-fit', folded)).toMatch(
      /--roWordCap: [^;]*var\(--roStarts\)[^;]*var\(--roHandle\)/u,
    );
    expect(cssRule('.ro-fit:has(.ro-handle)', folded)).toContain('--roHandle: calc(');
    expect(cssRule('.ro-fit:has(.is-next-day)', folded)).toContain('--roStarts: 92px');
    expect(cssRule('.ro-fit:has(.is-next-day.is-long)', folded)).toContain('--roStarts: 118px');
  });

  it('stands a weekday above its time, and the night’s words under their mark, under 24rem', () => {
    expect(cssRule('.ro-table td.ro-starts', small)).toContain('white-space: normal');
    expect(cssRule('.ro-fit:has(.is-next-day)', small)).toContain('--roStarts: 72px');
    expect(cssRule('.ro-mark', small)).toContain('flex-direction: column');
    expect(cssRule('.ro-fit:has(.ro-mark) .ro-table .ro-starts', small)).toContain('width: 56px');
    expect(cssRule('.ro-fit:has(.ro-mark)', small)).toContain('--roStarts: 56px');
    expect(cssRule('.ro-fit:has(.ro-starts.is-long)', small)).toContain('--roStarts: 75px');
  });

  it('takes a long weekday’s room on the running day from the padding, not from the pill, under 24rem', () => {
    const long = '.ro-fit:has(.ro-mark):has(.ro-starts.is-long)';
    expect(cssRule(long, small)).toContain('--roStarts: 71px');
    expect(cssRule(`${long} .ro-table .ro-starts`, small)).toContain('width: 71px');
    expect(cssRule(`${long} .ro-table .ro-starts`, small)).toContain(
      'padding-right: var(--spaceXs)',
    );
    expect(cssRule(`${long} .ro-table tbody .ro-handle`, small)).toContain(
      'padding-right: var(--spaceXxs)',
    );
  });
});

describe('Long rows inside the card from 641 to 720 px (sc-220062)', () => {
  const folded = mediaBlock(
    '(width <= 720px)',
    SCHEDULE_CSS.slice(SCHEDULE_CSS.lastIndexOf('@media (width <= 720px)')),
  );
  const phone = mediaBlock(
    '(width <= 40rem)',
    SCHEDULE_CSS.slice(SCHEDULE_CSS.lastIndexOf('@media (width <= 40rem)')),
  );

  it('takes Move’s word from a pill’s cap, and only its button at 40rem', () => {
    expect(cssRule('.ro-fit:has(.ro-handle)', folded)).toContain('var(--roGrip)');
    expect(cssRule('.ro-fit', folded)).toContain('--roGrip: 94px');
    expect(cssRule('.ro-fit', folded)).toContain('--roGripPad: var(--spaceXs)');
    expect(cssRule('.ro-fit', phone)).toContain('--roGrip: var(--sizeHit)');
  });

  const between = mediaBlock('(40rem < width <= 1022px)', SCHEDULE_CSS);
  const capped = mediaBlock('(40rem < width <= 720px)', SCHEDULE_CSS);

  it('wraps a pill or an owner’s word only past the room Starts and Move leave at their narrowest', () => {
    expect(cssRule('.ro-fit', between)).toMatch(
      /--roLineCap: [^;]*var\(--roStartsLeast\)[^;]*var\(--roHandleLeast\)/u,
    );
    expect(cssRule('.ro-fit .ro-pill', capped)).toContain('width: max-content');
    expect(cssRule('.ro-fit .ro-pill', capped)).toContain('max-width: var(--roLineCap)');
    expect(cssRule('.ro-fit .ro-word', capped)).toContain('max-width: var(--roLineCap)');
  });

  it('lets a pill into part of the last cell’s empty padding, so wider text keeps its line', () => {
    expect(cssRule('.ro-fit', between)).toMatch(/--roLineCap: [^;]*- var\(--spaceXs\)\)/u);
  });

  it.each([
    ['.ro-fit:lang(en):has(.is-next-day.is-long)', '104px'],
    ['.ro-fit:lang(fr):has(.is-next-day.is-long)', '98px'],
  ])('counts a long start after midnight at its own width, in %s', (rule, starts) => {
    expect(cssRule(rule, between)).toContain(`--roStartsLeast: ${starts}`);
  });

  it('counts Move at its own width in each language', () => {
    expect(cssRule('.ro-fit', between)).toContain('--roMove: 67px');
    expect(cssRule('.ro-fit:lang(es)', between)).toContain('--roMove: 72px');
    expect(cssRule('.ro-fit:lang(pt)', between)).toContain('--roMove: 72px');
    expect(cssRule('.ro-fit:lang(fr)', between)).toContain('--roMove: 87px');
    expect(cssRule('.ro-fit:has(.ro-grip)', between)).toContain('var(--roMove)');
  });

  it.each([
    ['.ro-fit', '51px', '46px', '67px'],
    ['.ro-fit:lang(es)', '84px', '56px', null],
    ['.ro-fit:lang(fr)', '68px', '88px', '53px'],
    ['.ro-fit:lang(pt)', '81px', '56px', '64px'],
  ])('counts each mark of the night at its own width, in %s', (rule, done, now, skipped) => {
    const widths = cssRule(rule, between);
    expect(widths).toContain(`--roDone: ${done}`);
    expect(widths).toContain(`--roNow: ${now}`);
    if (skipped != null) expect(widths).toContain(`--roSkipped: ${skipped}`);
  });

  it('leaves a pill the room beside the marks its own card shows, and no fixed column', () => {
    expect(between).not.toMatch(/--roHandleLeast: [1-9]/u);
    expect(cssRule('.ro-fit:has(.ro-handle)', between)).toMatch(
      /--roHandleLeast: calc\(\s*max\([^;]*--roMoveShown[^;]*--roDoneShown[^;]*--roNowShown[^;]*--roSkippedShown/u,
    );
    expect(cssRule('.ro-fit:has(.is-done)', between)).toContain('var(--roDone)');
    expect(cssRule('.ro-fit:has(.is-running)', between)).toContain('var(--roNow)');
    expect(cssRule('.ro-fit:has(.is-skipped)', between)).toContain('var(--roSkipped)');
  });

  it('gives Canada’s French its own Starts, before the weekday’s wider one', () => {
    const long = '.ro-fit:lang(fr):has(.is-long)';
    expect(cssRule(long, between)).toContain('--roStartsLeast: 65px');
    expect(between.indexOf(long)).toBeLessThan(
      between.indexOf('.ro-fit:has(.is-next-day.is-long)'),
    );
  });

  it('sets the phone’s button after the 720 px word, so the later rule wins', () => {
    const word = SCHEDULE_CSS.indexOf('--roGrip: 94px');
    expect(word).toBeGreaterThan(-1);
    expect(SCHEDULE_CSS.indexOf('--roGrip: var(--sizeHit)')).toBeGreaterThan(word);
  });

  it('tightens Move up to 41rem only, in a card with a course and Move, and leaves the lit row’s bar clear', () => {
    const tight = mediaBlock('(40rem < width <= 41rem)', SCHEDULE_CSS);
    expect(cssRule('.ro-fit:has(.ro-course):has(.ro-grip)', tight)).toContain('--roGrip: 83px');
    expect(cssRule('.ro-fit:has(.ro-course):has(.ro-grip)', tight)).toContain('--roGripPad: 3px');
    expect(cssRule('.ro-fit:has(.ro-course):has(.ro-grip)', tight)).toContain('--roMoveTrim: 6px');
    expect(cssRule('.ro-fit:has(.ro-course):has(.ro-grip) .ro-handle', tight)).toContain(
      'padding-left: 3px',
    );
    expect(cssRule('.ro-fit:has(.ro-course):has(.ro-grip) .ro-grip', tight)).toContain(
      'padding-inline: 3px',
    );
    expect(cssRule('.ro-table tr.is-lit td:first-child', SCHEDULE_CSS)).toContain('inset 3px 0 0');
  });

  it('keeps Move’s focus ring within the 3px beside it, up to 41rem (sc-223248)', () => {
    const tight = mediaBlock('(40rem < width <= 41rem)', SCHEDULE_CSS);
    const ring = cssRule('.ro-fit:has(.ro-course):has(.ro-grip) .ro-grip', tight);
    expect(ring).toMatch(/--deskRing:\s*0 0 0 2px var\(--colorAccent\),\s*0 0 0 3px /u);
  });

  it('leaves a card with a course and no Move as it was, up to 41rem', () => {
    const tight = mediaBlock('(40rem < width <= 41rem)', SCHEDULE_CSS);
    const cards = tight.match(/\.ro-fit[^\s{]*/gu) ?? [];
    expect(cards).toHaveLength(3);
    for (const card of cards) expect(card).toContain(':has(.ro-grip)');
  });
});

describe('Long rows inside the card from 721 to 1022 px (sc-221811)', () => {
  const wide = mediaBlock('(720px < width <= 1022px)', SCHEDULE_CSS);
  const at = wide.indexOf('@container (width < 35rem)');
  const columns = wide.slice(0, at);
  const folded = wide.slice(at);

  it('shares what the other columns leave between a course and an owner, never more', () => {
    const share = (rule: string) =>
      Number(/var\(--roShared\) \* ([\d.]+)/u.exec(cssRule(rule, columns))?.[1]);
    expect(share('.ro-table') + share('.ro-table .ro-owner')).toBeCloseTo(1);
    expect(cssRule('.ro-table', columns)).toMatch(
      /--roShared: calc\(100cqw - var\(--roHandle\) - var\(--roStarts\) - 72px\)/u,
    );
  });

  it.each([
    ['.ro-fit', '64px'],
    ['.ro-fit:has(.is-long)', '78px'],
    ['.ro-fit:has(.is-next-day)', '93px'],
    ['.ro-fit:has(.is-next-day.is-long)', '122px'],
  ])('counts Starts at its widest in %s', (rule, starts) => {
    expect(cssRule(rule, columns)).toContain(`--roStarts: ${starts}`);
  });

  it('folds a card under 35rem as at 720 px, by the card’s width', () => {
    expect(at).toBeGreaterThan(-1);
    expect(cssRule('.ro-table .ro-wide', folded)).toContain('display: none');
    expect(cssRule('.ro-table .ro-starts', folded)).toContain('width: 72px');
    expect(cssRule('.ro-under', folded)).toContain('display: block');
    expect(cssRule('.ro-fit .ro-pill', folded)).toContain('max-width: var(--roLineCap)');
    expect(cssRule('.ro-fit .ro-word', folded)).toContain('max-width: var(--roLineCap)');
  });
});

describe('A course beside Move and a start after midnight from 1023 to 1100 px (sc-224581, sc-228235)', () => {
  const HELD = '.ro-fit:has(.is-next-day):has(.ro-grip) .ro-course';
  const DINNER = item('it_dinner', 'Dinner', '2030-11-15T20:00:00+00:00', '2030-11-15', {
    course: { id: 'c_main', name: 'Plat principal : filet de bœuf et purée de patates douces' },
  });

  it('ends the course sooner in that range', () => {
    expect(cssRule(HELD, mediaBlock('(1022px < width <= 1100px)', SCHEDULE_CSS))).toContain(
      'max-width: min(18rem, calc(100cqw - 25rem))',
    );
  });

  it.each([
    ['for an editor', [DINNER, LATE], OWNER_PERMISSIONS, 1],
    ['not for a viewer, who has no Move', [DINNER, LATE], ['events.read', 'run_of_show.read'], 0],
    ['not with no start after midnight', [DINNER, DRINKS], OWNER_PERMISSIONS, 0],
  ])('reaches the course %s', async (_, items, permissions, held) => {
    await onSchedule(
      { 'GET /api/events/ev_1/schedule': () => json({ schedule: schedule(items) }) },
      permissions,
    );

    await screen.findByRole('table', { name: 'Main' });
    expect(document.querySelectorAll('.ro-course')).toHaveLength(1);
    expect(document.querySelectorAll(HELD)).toHaveLength(held);
  });
});

describe('A course beside the night’s status words from 1023 to 1100 px (sc-224983)', () => {
  const HELD = '.ro-fit:has(.ro-mark) .ro-course';
  const DINNER = item('it_dinner', 'Dinner', '2030-11-15T20:00:00+00:00', '2030-11-15', {
    course: { id: 'c_main', name: 'Prato principal: filé ao molho de pimenta com purê e farofa' },
  });
  const STARTED = { ...DRINKS, startedAt: '2030-11-15T18:00:00+00:00' };
  const ENDED = { ...STARTED, endedAt: '2030-11-15T20:00:00+00:00' };

  it('ends the course sooner in that range', () => {
    expect(cssRule(HELD, mediaBlock('(1022px < width <= 1100px)', SCHEDULE_CSS))).toContain(
      'max-width: min(18rem, calc(100cqw - 25rem))',
    );
  });

  it.each([
    ['beside a running item', [STARTED, DINNER], 1],
    ['beside a done item', [ENDED, DINNER], 1],
    ['on a skipped item', [DRINKS, { ...DINNER, skipped: true }], 1],
    ['not with nothing started', [DRINKS, DINNER], 0],
  ])('reaches the course %s', async (_, items, held) => {
    await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule(items) }),
    });

    await screen.findByRole('table', { name: 'Main' });
    expect(document.querySelectorAll('.ro-course')).toHaveLength(1);
    expect(document.querySelectorAll(HELD)).toHaveLength(held);
  });
});

describe('The running day’s trail and switch up to 60rem (sc-220063, sc-223248)', () => {
  it('stands the switch under the trail, at the left edge and its own width', () => {
    const phone = mediaBlock('(width <= 40rem)', SCHEDULE_CSS);
    const beside = mediaBlock('(width <= 60rem)', SCHEDULE_CSS);
    const row = '.ro:not(.nt) .ev-crumb-row:has(.nt-switch)';
    expect(cssRule('.ro .ev-crumb ol', phone)).toContain('flex-wrap: wrap');
    expect(cssRule(row, beside)).toContain('flex-wrap: wrap');
    expect(cssRule(`${row} .ev-crumb`, beside)).toContain('flex: 1 0 100%');
    expect(cssRule('.ro:not(.nt) .ev-crumb-row .nt-switch', beside)).toContain(
      'margin-inline-start: 0',
    );
  });

  it('leaves the Run of show’s header, which is .ro too, to its own rules (sc-223248)', () => {
    const beside = mediaBlock('(width <= 60rem)', SCHEDULE_CSS);
    const rows = beside.match(/\.ro\S* \.ev-crumb-row/gu) ?? [];
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(row).toContain(':not(.nt)');
  });

  it('scrolls a wide table inside its card, where the keyboard reaches it (sc-223248)', async () => {
    await onSchedule({
      'GET /api/events/ev_1/schedule': () => json({ schedule: schedule([DRINKS, PHOTOS]) }),
    });
    for (const name of ['Main', 'Garden']) {
      const table = await screen.findByRole('table', { name });
      const frame = screen.getByRole('group', { name });
      expect(frame.tabIndex).toBe(0);
      expect(table.parentElement).toBe(frame);
    }
    const frame = cssRule('.ro-fit', SCHEDULE_CSS);
    expect(frame).toContain('overflow-x: auto');
    expect(frame).toContain('position: relative');
  });
});
