import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { setLanguage } from '../../../i18n/index.ts';
import { __setSessionState } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { cssRule, stylesheet } from '../../../test-styles.ts';
import { routes } from '../../index.tsx';

const NEEDS_CSS = stylesheet(import.meta.dirname, 'dietaryNeeds.css');

const t = i18next.getFixedT('en');
const COMING = t('dietaryNeeds.sub', { n: 48 });
const NO_GLUTEN = t('dietaryNeeds.allergyWarning', {
  course: 'Dessert',
  count: 3,
  allergen: 'gluten',
});

const IRE = membership({ id: 'org_1', name: 'Ìrè Events' });

const EVENT = {
  id: 'ev_1',
  organisationId: 'org_1',
  name: 'Adaeze and Tunde',
  type: 'wedding',
  status: 'live',
  startsAt: '2030-11-15T18:00:00+01:00',
  endsAt: '2030-11-16T02:00:00+01:00',
  timeZone: 'Africa/Lagos',
  dayCount: 1,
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
  roleOnEvent: null,
};

const course = (id: string, name: string, answer = 'choose') => ({
  id,
  name,
  servedAt: null,
  answer,
  skippable: false,
  dishes: [],
  ownItems: [],
  items: [],
});

const STARTER = course('c_starter', 'Starter', 'same');
const MAIN = course('c_main', 'Main');
const DESSERT = course('c_dessert', 'Dessert');

const soup = (suits: boolean) => ({
  course: 'c_starter',
  name: 'Starter',
  answer: 'same',
  dish: 'Pepper soup',
  suits,
});
const main = (suits: number) => ({ course: 'c_main', name: 'Main', answer: 'choose', suits });
const dessert = (suits: number) => ({
  course: 'c_dessert',
  name: 'Dessert',
  answer: 'choose',
  suits,
});

const row = (
  kind: string,
  code: string,
  count: number,
  courses: unknown[] = [],
  names: string[] | null = [],
) => ({ kind, code, count, names, courses });

const ROWS = [
  row('allergen', 'gluten', 3, [soup(true), main(2), dessert(0)], ['Oliver Grant', 'Ada Obi']),
  row('allergen', 'peanuts', 2, [soup(true), main(1), dessert(1)]),
  row('allergen', 'milk', 2, [soup(true), main(1), dessert(1)]),
  row('diet', 'vegetarian', 12, [soup(false), main(1), dessert(2)]),
  row('diet', 'kosher', 2, [soup(false), main(1), dessert(1)]),
  row('diet', 'no_pork', 1, [soup(false), main(0), dessert(0)]),
];

const needsOf = (more: Record<string, unknown> = {}) => ({
  needs: { coming: 48, names: true, rows: ROWS, other: null, ...more },
});

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), {
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });

async function onMenu(
  needs: () => unknown,
  courses: () => unknown[] = () => [STARTER, MAIN, DESSERT],
): Promise<string[]> {
  const sent: string[] = [];
  __setSessionState({
    status: 'signedIn',
    session: {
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
      outsideEvents: [],
    },
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    sent.push(line);

    if (line === 'GET /api/events/ev_1') return json({ event: EVENT });
    if (line === 'GET /api/events/ev_1/menu') return json({ menu: { courses: courses() } });
    if (line === 'GET /api/events/ev_1/menu/needs') {
      const body = await needs();

      return body == null ? new Response(null, { status: 503 }) : json(body);
    }
    if (line === 'POST /api/events/ev_1/menu/courses/c_main/move')
      return json({ menu: { courses: [MAIN, STARTER, DESSERT] } });

    return json({});
  });
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1/menu'] })}
    />,
  );
  await screen.findByRole('heading', { level: 2, name: 'Dietary needs' });

  return sent;
}

const section = () => screen.getByRole('region', { name: 'Dietary needs' });
const rowsShown = () =>
  within(section())
    .getAllByText(/^\d+ /u, { selector: '.dn-need' })
    .map((one) => one.textContent);

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await setLanguage(null);
});

describe('Dietary needs on the Menu (sc-3916)', () => {
  it('lists needs biggest first, a tie allergies first then alphabetically, and Other last', async () => {
    await onMenu(() => needsOf({ other: { count: 20, people: [] } }));

    await within(section()).findByText(COMING);
    expect(rowsShown()).toEqual([
      '12 vegetarian',
      '3 gluten (coeliac)',
      '2 milk',
      '2 peanuts',
      '2 kosher',
      '1 no pork',
      '20 other needs',
    ]);
    expect(within(section()).getByText('Not checked against the menu.')).toBeDefined();
  });

  it('says how many dishes suit on a course guests choose, and whether the one dish does on Everyone gets the same', async () => {
    await onMenu(() => needsOf());

    const gluten = (await within(section()).findByText('3 gluten (coeliac)')).closest('li');
    const lines = within(gluten as HTMLElement).getAllByText(/suit|nothing/u);
    expect(lines.map((one) => one.textContent)).toEqual([
      'StarterPepper soup suits',
      'Main2 dishes suit',
      NO_GLUTEN,
    ]);
    expect(within(section()).getAllByText('Main')[0]?.parentElement?.textContent).toBe(
      'Main1 dish suits',
    );
    expect(within(section()).getAllByText('Pepper soup does not suit')).toHaveLength(3);
  });

  it('counts the warned courses at the top, repeats each on its card, and See dietary needs moves focus', async () => {
    await onMenu(() => needsOf());

    expect(await screen.findByText('2 courses have nothing for someone.')).toBeDefined();
    const card = (name: string) => screen.getByRole('listitem', { name });
    expect(within(card('Main')).getByText('Main has nothing pork-free for 1 guest.')).toBeDefined();
    expect(
      within(card('Dessert'))
        .getAllByText(/has nothing/u)
        .map((one) => one.textContent),
    ).toEqual([NO_GLUTEN, 'Dessert has nothing pork-free for 1 guest.']);
    expect(within(card('Starter')).queryByText(/does not suit|has nothing/u)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'See dietary needs' }));
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Dietary needs' }));
  });

  it('holds every icon at its size when the words beside it wrap', async () => {
    await onMenu(() => needsOf({ names: false }));
    await within(section()).findByText(NO_GLUTEN);

    const parts = ':is(.dn, .dn-top, .dn-course-warns)';
    expect(cssRule(`${parts} svg`, NEEDS_CSS)).toContain('flex: none;');
    const icons = [
      ...document.querySelectorAll('.dn-line.is-warn svg, .dn-counts-only svg, .dn-top svg'),
    ];
    expect(document.querySelector('.dn-course-warns .dn-line.is-warn svg')).not.toBeNull();
    expect(icons.filter((icon) => icon.closest(parts) == null)).toEqual([]);
  });

  it('has no top line when only Everyone gets the same does not suit', async () => {
    await onMenu(() => needsOf({ rows: [row('diet', 'vegan', 1, [soup(false), main(1)])] }));

    expect(await within(section()).findByText('1 vegan')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'See dietary needs' })).toBeNull();
  });

  it('shows who has a need, and each person’s own words on Other', async () => {
    await onMenu(() =>
      needsOf({
        other: {
          count: 3,
          people: [
            { name: 'Ngozi Eze', words: ['Kiwi', 'No mushrooms'] },
            { name: 'Bola Ajayi', words: ['Cinnamon'] },
          ],
        },
      }),
    );

    const show = await screen.findByRole('button', { name: 'Show names, 3 gluten (coeliac)' });
    expect(show.getAttribute('aria-expanded')).toBe('false');
    expect(document.getElementById('dn-names-allergen-gluten')?.hidden).toBe(true);
    fireEvent.click(show);
    expect(
      screen
        .getByRole('button', { name: 'Hide names, 3 gluten (coeliac)' })
        .getAttribute('aria-expanded'),
    ).toBe('true');
    expect(document.getElementById('dn-names-allergen-gluten')?.hidden).toBe(false);
    expect(document.getElementById('dn-names-allergen-gluten')?.textContent).toBe(
      'Ada ObiOliver Grant',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Show names, 3 other needs' }));
    expect(document.getElementById('dn-names-other')?.textContent).toBe(
      'Bola AjayiCinnamonNgozi EzeKiwi; No mushrooms',
    );
  });

  it('says Counts only, with no Show names, when the API sends none', async () => {
    const rows = ROWS.map((one) => ({ ...one, names: null }));
    await onMenu(() => needsOf({ names: false, rows, other: { count: 1, people: null } }));

    expect(
      await screen.findByText('Counts only. Names are shown to people who can manage guests.'),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: /Show names/u })).toBeNull();
    expect(within(section()).getByText('1 other need')).toBeDefined();
  });

  it('reads No dietary needs recorded with nobody counted having one', async () => {
    await onMenu(() => needsOf({ names: false, rows: [] }));

    expect(await screen.findByText('No dietary needs recorded')).toBeDefined();
    expect(screen.queryByText(/^Counts only/u)).toBeNull();
  });

  it('shows each need’s count with no courses at all', async () => {
    await onMenu(
      () => needsOf({ rows: [row('diet', 'halal', 4)] }),
      () => [],
    );

    expect(await within(section()).findByText('4 halal')).toBeDefined();
    expect(section().querySelector('.dn-lines')).toBeNull();
  });

  it('loads on its own, warning nowhere until it has', async () => {
    let answer: (body: unknown) => void = () => undefined;
    const answered = new Promise((resolve) => (answer = resolve));
    await onMenu(() => answered);

    expect(within(section()).getByText('Loading dietary needs…')).toBeDefined();
    expect(screen.queryByText(/has nothing|have nothing/u)).toBeNull();

    await act(async () => answer(needsOf()));
    expect(await screen.findByText('2 courses have nothing for someone.')).toBeDefined();
  });

  it('reads the figures again at once when the menu changes', async () => {
    let rows = ROWS;
    const sent = await onMenu(() => needsOf({ rows }));
    await within(section()).findByText('12 vegetarian');

    rows = [row('diet', 'vegan', 5)];
    fireEvent.click(screen.getByRole('button', { name: 'Move Main up' }));

    expect(await within(section()).findByText('5 vegan')).toBeDefined();
    expect(sent.filter((one) => one.endsWith('/menu/needs')).length).toBeGreaterThan(1);
  });

  it('reads them again within 10 seconds, keeping what it has when a read fails', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let body: unknown = needsOf();
    await onMenu(() => body);
    await within(section()).findByText('12 vegetarian');

    body = null;
    await act(() => vi.advanceTimersByTimeAsync(8000));
    expect(within(section()).getByText('12 vegetarian')).toBeDefined();

    body = needsOf({ rows: [row('diet', 'vegetarian', 13)] });
    await act(() => vi.advanceTimersByTimeAsync(8000));
    await waitFor(() => expect(within(section()).getByText('13 vegetarian')).toBeDefined());
  });

  const FAILED =
    'Dietary needs did not load. The courses are not checked against them until they do.';
  const retryButton = () => within(section()).getByRole('button', { name: 'Try again' });

  it('says the first read failed, warns nowhere, and loads without Try again once the API answers', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let body: unknown = null;
    await onMenu(() => body);

    expect((await within(section()).findByRole('alert')).textContent).toBe(FAILED);
    expect(within(section()).queryByText('Loading dietary needs…')).toBeNull();
    expect(section().querySelector('.dn-sub')).toBeNull();
    expect(screen.queryByText(/has nothing|have nothing/u)).toBeNull();

    body = needsOf();
    await act(() => vi.advanceTimersByTimeAsync(8000));
    expect(await within(section()).findByText('12 vegetarian')).toBeDefined();
    expect(within(section()).queryByRole('alert')).toBeNull();
    expect(screen.getByText('2 courses have nothing for someone.')).toBeDefined();
  });

  it('shows the loading state on Try again, focuses the heading, and says so again when that fails too', async () => {
    let answer: ((body: unknown) => void) | null = null;
    let first = true;
    await onMenu(() => {
      if (!first) return new Promise((resolve) => (answer = resolve));
      first = false;

      return null;
    });
    await within(section()).findByRole('alert');

    fireEvent.click(retryButton());
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Dietary needs' }));
    expect(within(section()).getByText('Loading dietary needs…')).toBeDefined();
    expect(within(section()).queryByRole('alert')).toBeNull();

    await waitFor(() => expect(answer).not.toBeNull());
    await act(async () => answer?.(null));
    expect((await within(section()).findByRole('alert')).textContent).toBe(FAILED);
  });

  it('keeps the figures and says when they are from when a later read fails, until one works', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(2026, 11, 12, 19, 42, 10) });
    let read: () => unknown = () => needsOf();
    await onMenu(() => read());
    await within(section()).findByText('12 vegetarian');
    expect(within(section()).queryByText(/^Not up to date/u)).toBeNull();

    read = () => null;
    await act(() => vi.advanceTimersByTimeAsync(64_000));
    const line = await within(section()).findByText(
      'Not up to date. These figures are from 19:42.',
    );
    expect(line.closest('[role="status"]')).not.toBeNull();
    expect(within(section()).getByText('12 vegetarian')).toBeDefined();
    expect(screen.getByText('2 courses have nothing for someone.')).toBeDefined();

    let answer: ((body: unknown) => void) | null = null;
    read = () => new Promise((resolve) => (answer = resolve));
    const button = retryButton() as HTMLButtonElement;
    fireEvent.click(button);
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Dietary needs' }));

    await waitFor(() => expect(answer).not.toBeNull());
    await act(async () => answer?.(needsOf({ rows: [row('diet', 'vegetarian', 13)] })));
    expect(await within(section()).findByText('13 vegetarian')).toBeDefined();
    expect(within(section()).queryByText(/^Not up to date/u)).toBeNull();
  });
});
