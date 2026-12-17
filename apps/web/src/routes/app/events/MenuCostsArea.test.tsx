import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setSessionState, type Session } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { cssRule, mediaBlock, stylesheet } from '../../../test-styles.ts';
import { routes } from '../../index.tsx';

const hub = vi.hoisted(() => ({ heard: new Map<string, (data: unknown) => void>() }));

vi.mock('./useHubTopics.ts', () => ({
  useHubTopics: (
    topics: readonly string[],
    _subscribe: unknown,
    onMessage: (data: unknown) => void,
  ) => {
    hub.heard.set(topics.join(' '), onMessage);
  },
}));

function menuChangedElsewhere(): void {
  act(() => {
    for (const heard of hub.heard.values()) heard({});
  });
}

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
    outsideEvents: [],
  };

  __setSessionState({ status: 'signedIn', session });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });
}

function problem(status: number, more: Record<string, unknown>): Response {
  return new Response(
    JSON.stringify({
      type: 'https://soirely.com/errors/validation_failed',
      title: 'validation_failed',
      status,
      ...more,
    }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

const ngn = (amount: string) => ({ amount, currency: 'NGN' });

function dish(id: string, name: string, more: Record<string, unknown> = {}) {
  return {
    id,
    name,
    description: null,
    allergens: [],
    diets: [],
    libraryDishId: null,
    picked: false,
    variants: [],
    choices: [],
    offered: true,
    items: [],
    cost: null,
    pricedIn: null,
    costFilled: false,
    library: null,
    ...more,
  };
}

const variant = (id: string, name: string, cost: unknown, children = false) => ({
  id,
  name,
  for: children ? 'children' : 'everyone',
  allergens: [],
  diets: [],
  picked: false,
  cost,
  pricedIn: null,
});

const course = (id: string, name: string, dishes: unknown[]) => ({
  id,
  name,
  servedAt: null,
  answer: 'choose',
  skippable: false,
  dishes,
  ownItems: [],
  items: [],
});

const SOUP = dish('d_soup', 'Pepper soup', { cost: ngn('9500.00') });
const FISH = variant('v_fish', 'Fish', ngn('18000.00'));
const KIDS = variant('v_kids', 'Children’s portion', null, true);
const RICE = dish('d_rice', 'Jollof rice', { variants: [FISH, KIDS] });
const ASUN = dish('d_asun', 'Asun');
const MENU = {
  courses: [
    course('c1', 'Starter', [SOUP]),
    course('c2', 'Main', [RICE, ASUN]),
    course('c3', 'Drinks', []),
  ],
};

type Answer = (body: unknown) => Response | Promise<Response>;

function open(
  answers: Record<string, Answer>,
  { permissions = OWNER_PERMISSIONS, at = '/app/events/ev_1/menu/costs' } = {},
): { line: string; body: unknown }[] {
  const sent: { line: string; body: unknown }[] = [];
  signedIn();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const line = `${init?.method ?? 'GET'} ${url.pathname}`;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    sent.push({ line, body });
    const answer = answers[line];
    if (answer != null) return answer(body);
    if (line === 'GET /api/events/ev_1') return json({ event: { ...EVENT, permissions } });
    if (line === 'GET /api/events/ev_1/menu') return json({ menu: MENU });
    if (line === 'GET /api/events/ev_1/menu/needs')
      return json({ needs: { coming: 0, names: true, rows: [], other: null } });

    return json({});
  });
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [at] })} />);

  return sent;
}

const field = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement;

afterEach(() => {
  vi.restoreAllMocks();
  hub.heard.clear();
});

const names = () => screen.getAllByRole('textbox').map((one) => one.getAttribute('aria-label'));

const priced = (dishes: { soup?: unknown; kids?: unknown; asun?: unknown; fish?: unknown }) => ({
  courses: [
    course('c1', 'Starter', [{ ...SOUP, cost: dishes.soup ?? SOUP.cost }]),
    course('c2', 'Main', [
      {
        ...RICE,
        variants: [
          { ...FISH, cost: dishes.fish ?? FISH.cost },
          { ...KIDS, cost: dishes.kids ?? null },
        ],
      },
      { ...ASUN, cost: dishes.asun ?? null },
    ]),
  ],
});

describe('Costs (sc-164045)', () => {
  it('lists every plain dish and every variant in menu order, named for itself, with the count of what is unpriced', async () => {
    open({});

    expect(await screen.findByText('2 of 4 not priced yet')).toBeTruthy();
    expect(screen.getAllByRole('textbox').map((one) => one.getAttribute('aria-label'))).toEqual([
      'Pepper soup',
      'Jollof rice, Fish',
      'Jollof rice, Children’s portion',
      'Asun',
    ]);
    expect(field('Pepper soup').value).toBe('9,500.00');
    expect(screen.queryByText('Drinks')).toBeNull();
    expect(screen.getByText('Children only')).toBeTruthy();
  });

  it('saves only what changed, together, a cleared field as no cost and a 0 as 0, then counts again', async () => {
    const sent = open({
      'PUT /api/events/ev_1/menu/costs': () =>
        json({
          menu: {
            courses: [
              course('c1', 'Starter', [{ ...SOUP, cost: null }]),
              course('c2', 'Main', [
                {
                  ...RICE,
                  variants: [FISH, { ...KIDS, cost: ngn('0.00') }],
                },
                ASUN,
              ]),
            ],
          },
        }),
    });
    await screen.findByText('2 of 4 not priced yet');

    fireEvent.change(field('Pepper soup'), { target: { value: '' } });
    fireEvent.change(field('Jollof rice, Children’s portion'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save costs' }));

    expect(await screen.findByText('Saved 2 costs.')).toBeTruthy();
    expect(sent.find((one) => one.line === 'PUT /api/events/ev_1/menu/costs')?.body).toEqual({
      costs: [
        { dish: 'd_soup', variant: null, cost: null },
        { dish: 'd_rice', variant: 'v_kids', cost: { amount: '0.00', currency: 'NGN' } },
      ],
    });
    expect(screen.getByText('2 of 4 not priced yet')).toBeTruthy();
  });

  it('says No costs changed and sends nothing when nothing changed', async () => {
    const sent = open({});
    await screen.findByText('2 of 4 not priced yet');

    fireEvent.click(screen.getByRole('button', { name: 'Save costs' }));

    expect(await screen.findByText('No costs changed.')).toBeTruthy();
    expect(sent.some((one) => one.line.startsWith('PUT'))).toBe(false);
  });

  it('refuses a field that is not a number before sending, with focus on the first refused', async () => {
    const sent = open({});
    await screen.findByText('2 of 4 not priced yet');

    fireEvent.change(field('Asun'), { target: { value: '4 naira' } });
    fireEvent.change(field('Pepper soup'), { target: { value: '12.505' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save costs' }));

    expect(await screen.findByText('Nothing saved. 2 costs need a number.')).toBeTruthy();
    expect(screen.getAllByText('Enter the cost as a number, like 12.50.')).toHaveLength(2);
    await waitFor(() => expect(document.activeElement).toBe(field('Pepper soup')));
    expect(sent.some((one) => one.line.startsWith('PUT'))).toBe(false);
  });

  it('uses the taller Save costs bar before scrolling the refused field and its error into view', async () => {
    open({});
    await screen.findByText('2 of 4 not priced yet');
    const save = screen.getByRole('button', { name: 'Save costs' });
    const bar = save.closest('.mcost-bar') as HTMLElement;
    const form = save.closest('form') as HTMLFormElement;
    const refused = field('Asun').closest('.mcost-field') as HTMLElement;
    Object.defineProperty(bar, 'offsetHeight', {
      get: () => (bar.textContent?.includes('Nothing saved.') ? 97 : 77),
    });
    form.style.setProperty('--mcostBar', '77px');
    const clearance = vi.fn(() => form.style.getPropertyValue('--mcostBar'));
    refused.scrollIntoView = clearance;

    fireEvent.change(field('Asun'), { target: { value: '4 naira' } });
    fireEvent.click(save);

    expect(await screen.findByText('Enter the cost as a number, like 12.50.')).toBeTruthy();
    expect(clearance).toHaveBeenCalledWith({ block: 'nearest' });
    expect(clearance.mock.results[0]?.value).toBe('97px');
  });

  it.each(['not_found', 'cost_currency_required'])(
    'keeps every field as typed and shows the generic refusal for %s',
    async (code) => {
      open({
        'PUT /api/events/ev_1/menu/costs': () =>
          problem(422, {
            currency: 'NGN',
            violations: [{ propertyPath: 'costs.1.cost', message: 'API detail', code }],
          }),
      });
      await screen.findByText('2 of 4 not priced yet');

      fireEvent.change(field('Pepper soup'), { target: { value: '10000' } });
      fireEvent.change(field('Asun'), { target: { value: '4000' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save costs' }));

      expect(await screen.findByText('Nothing saved. What you typed is still here.')).toBeTruthy();
      expect(screen.getByText('This cost was not saved. Check it and save again.')).toBeTruthy();
      expect(field('Pepper soup').value).toBe('10000');
      await waitFor(() => expect(document.activeElement).toBe(field('Asun')));
    },
  );

  it('prioritises the last input and its API refusal when the field caption clips the input', async () => {
    open({
      'PUT /api/events/ev_1/menu/costs': () =>
        problem(422, {
          violations: [{ propertyPath: 'costs.0.cost', code: 'not_found' }],
        }),
    });
    await screen.findByText('2 of 4 not priced yet');
    const input = field('Asun');
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    const bounds = vi
      .spyOn(input, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(0, -18, 288, 52));

    try {
      fireEvent.change(input, { target: { value: '4000' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save costs' }));

      const error = await screen.findByText('This cost was not saved. Check it and save again.');
      await waitFor(() => expect(document.activeElement).toBe(input));
      const calls = scroll.mock.contexts.map((element, index) => [
        element,
        scroll.mock.calls[index],
      ]);
      expect(calls).toContainEqual([error, [{ block: 'end' }]]);
      expect(calls).toContainEqual([input, [{ block: 'start' }]]);
    } finally {
      scroll.mockRestore();
      bounds.mockRestore();
    }
  });

  it('after the event’s currency changed, says so above the list, shows the new code on each field and focuses the first changed', async () => {
    open({
      'PUT /api/events/ev_1/menu/costs': () =>
        problem(422, {
          currency: 'GBP',
          violations: [
            { propertyPath: 'costs.0.cost', message: 'x', code: 'cost_currency_changed' },
          ],
        }),
    });
    await screen.findByText('2 of 4 not priced yet');

    fireEvent.change(field('Asun'), { target: { value: '40' } });
    fireEvent.change(field('Pepper soup'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save costs' }));

    expect(
      await screen.findByText('This event’s currency is now GBP. Check the costs and save again.'),
    ).toBeTruthy();
    expect(screen.getAllByText('GBP')).toHaveLength(4);
    expect(field('Asun').value).toBe('40');
    await waitFor(() => expect(document.activeElement).toBe(field('Pepper soup')));
  });

  it('shows only unpriced rows with Show unpriced only', async () => {
    open({});
    await screen.findByText('2 of 4 not priced yet');

    fireEvent.click(screen.getByRole('switch', { name: 'Show unpriced only' }));

    expect(screen.getAllByRole('textbox').map((one) => one.getAttribute('aria-label'))).toEqual([
      'Jollof rice, Children’s portion',
      'Asun',
    ]);
  });

  it('scrolls a field Tab reaches clear of the Save costs bar', async () => {
    open({});
    await screen.findByText('2 of 4 not priced yet');
    const scrolled = vi.fn();
    const box = field('Asun').closest('.mcost-field') as HTMLElement;
    box.scrollIntoView = scrolled;
    field('Asun').focus();

    expect(scrolled).toHaveBeenCalledWith({ block: 'nearest' });
  });

  it('clears a field of the card bottom padding as well as the bar at a desk', () => {
    const desk = mediaBlock('(width > 40rem)', stylesheet(import.meta.dirname, 'menuCosts.css'));

    expect(desk).toMatch(/\.mcost-error,\s+\.mcost-field input\s*\{/u);
    expect(cssRule('.mcost-field input', desk)).toContain(
      'scroll-margin-bottom: calc(var(--mcostBar) + var(--spaceSm) + 48px)',
    );
    expect(cssRule('.shell-content.is-card')).toMatch(/padding: [^;]* 48px;/u);
  });

  it('keeps the save bar in flow and clears refused fields on short viewports', () => {
    const sheet = stylesheet(import.meta.dirname, 'menuCosts.css');
    const shortViewport = mediaBlock('(height <= 30rem)', sheet);
    const desk = mediaBlock('(width > 40rem)', sheet);

    expect(cssRule('.mcost-bar', shortViewport)).toMatch(/position:\s*static;/u);
    expect(shortViewport).toMatch(/\.mcost-field,\s+\.mcost-error,\s+\.mcost-field input\s*\{/u);
    expect(cssRule('.mcost-field input', shortViewport)).toMatch(
      /scroll-margin-bottom:\s*var\(--spaceSm\);/u,
    );
    expect(sheet.indexOf(shortViewport)).toBeGreaterThan(sheet.indexOf(desk));
    expect(sheet.indexOf(shortViewport)).toBeGreaterThan(
      sheet.indexOf(cssRule('.mcost-bar', sheet)),
    );
  });

  it('keeps currency prefixes on one line when the cost field narrows', () => {
    const sheet = stylesheet(import.meta.dirname, 'menuCosts.css');

    expect(cssRule('.mcost-field .vr-currency', sheet)).toMatch(/white-space:\s*nowrap;/u);
    expect(cssRule('.mcost-field .mcost-box', sheet)).toMatch(/min-width:\s*0;/u);
  });

  it('keeps a row priced by someone else in view and focused while Show unpriced only is on, with what was typed in it', async () => {
    let menu: unknown = MENU;
    const sent = open({
      'GET /api/events/ev_1/menu': () => json({ menu }),
      'PUT /api/events/ev_1/menu/costs': () => json({ menu: priced({ asun: ngn('40.00') }) }),
    });
    await screen.findByText('2 of 4 not priced yet');
    fireEvent.click(screen.getByRole('switch', { name: 'Show unpriced only' }));
    field('Asun').focus();
    fireEvent.change(field('Asun'), { target: { value: '40' } });

    menu = priced({ asun: ngn('35.00') });
    menuChangedElsewhere();

    expect(await screen.findByText('1 of 4 not priced yet')).toBeTruthy();
    expect(field('Asun').value).toBe('40');
    expect(document.activeElement).toBe(field('Asun'));

    fireEvent.click(screen.getByRole('button', { name: 'Save costs' }));
    expect(await screen.findByText('Saved 1 cost.')).toBeTruthy();
    expect(sent.find((one) => one.line.startsWith('PUT'))?.body).toEqual({
      costs: [{ dish: 'd_asun', variant: null, cost: { amount: '40.00', currency: 'NGN' } }],
    });
  });

  it('keeps a refused priced row in view while it is retyped with Show unpriced only on', async () => {
    const sent = open({
      'PUT /api/events/ev_1/menu/costs': () => json({ menu: priced({ soup: ngn('18.50') }) }),
    });
    await screen.findByText('2 of 4 not priced yet');
    fireEvent.change(field('Pepper soup'), { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Show unpriced only' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save costs' }));
    expect(await screen.findByText('Nothing saved. 1 cost needs a number.')).toBeTruthy();

    fireEvent.change(field('Pepper soup'), { target: { value: '1' } });
    expect(field('Pepper soup').value).toBe('1');
    fireEvent.change(field('Pepper soup'), { target: { value: '18.50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save costs' }));

    expect(await screen.findByText('Saved 1 cost.')).toBeTruthy();
    expect(sent.find((one) => one.line.startsWith('PUT'))?.body).toEqual({
      costs: [{ dish: 'd_soup', variant: null, cost: { amount: '18.50', currency: 'NGN' } }],
    });
    expect(names()).toEqual(['Jollof rice, Children’s portion', 'Asun']);
  });

  it('keeps a cost typed while the save is on its way, and asks before leaving with it', async () => {
    let answer: () => void = () => undefined;
    const answered = new Promise<void>((done) => {
      answer = done;
    });
    open({
      'PUT /api/events/ev_1/menu/costs': async () => {
        await answered;

        return json({ menu: priced({ soup: ngn('10.00') }) });
      },
    });
    await screen.findByText('2 of 4 not priced yet');
    fireEvent.change(field('Pepper soup'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save costs' }));
    fireEvent.change(field('Asun'), { target: { value: '40' } });
    answer();

    expect(await screen.findByText('Saved 1 cost.')).toBeTruthy();
    expect(field('Asun').value).toBe('40');
    expect(field('Pepper soup').value).toBe('10.00');
    fireEvent.click(screen.getByRole('link', { name: 'Back to the menu' }));
    expect(await screen.findByRole('alertdialog', { name: 'Leave without saving?' })).toBeTruthy();
  });

  it('says the menu cannot change once the event is over, not that the connection failed', async () => {
    open({
      'PUT /api/events/ev_1/menu/costs': () =>
        problem(409, { type: 'https://soirely.com/errors/menu_event_over' }),
    });
    await screen.findByText('2 of 4 not priced yet');
    fireEvent.change(field('Asun'), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save costs' }));

    expect(await screen.findByText(/Its menu cannot change after the date/u)).toBeTruthy();
    expect(screen.queryByText(/Check your connection/u)).toBeNull();
    expect(field('Asun').value).toBe('40');
  });

  it('says the role no longer allows it when the save is refused with a 403', async () => {
    open({
      'PUT /api/events/ev_1/menu/costs': () =>
        problem(403, { type: 'https://soirely.com/errors/forbidden' }),
    });
    await screen.findByText('2 of 4 not priced yet');
    fireEvent.change(field('Asun'), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save costs' }));

    expect(
      await screen.findByText(
        'Nothing was changed. Your role does not include the permission this needs.',
      ),
    ).toBeTruthy();
  });

  it('says to check the connection when the save never reached Soirely', async () => {
    open({
      'PUT /api/events/ev_1/menu/costs': () => {
        throw new TypeError('Failed to fetch');
      },
    });
    await screen.findByText('2 of 4 not priced yet');
    fireEvent.change(field('Asun'), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save costs' }));

    expect(
      await screen.findByText(
        'Nothing was saved. Check your connection, then press Save costs again.',
      ),
    ).toBeTruthy();
  });

  it('fills an untouched field with another member’s Cost and keeps a changed one as typed', async () => {
    let menu: unknown = MENU;
    open({ 'GET /api/events/ev_1/menu': () => json({ menu }) });
    await screen.findByText('2 of 4 not priced yet');
    fireEvent.change(field('Pepper soup'), { target: { value: '10000' } });

    menu = priced({ soup: ngn('9000.00'), fish: ngn('20000.00'), kids: ngn('5000.00') });
    menuChangedElsewhere();

    expect(await screen.findByText('1 of 4 not priced yet')).toBeTruthy();
    expect(field('Jollof rice, Fish').value).toBe('20,000.00');
    expect(field('Jollof rice, Children’s portion').value).toBe('5,000.00');
    expect(field('Pepper soup').value).toBe('10000');
  });

  it('fills a field typed in and put back with another member’s Cost, and then sends nothing', async () => {
    let menu: unknown = MENU;
    const sent = open({ 'GET /api/events/ev_1/menu': () => json({ menu }) });
    await screen.findByText('2 of 4 not priced yet');
    fireEvent.change(field('Asun'), { target: { value: '4' } });
    fireEvent.change(field('Asun'), { target: { value: '' } });

    menu = priced({ asun: ngn('35.00') });
    menuChangedElsewhere();

    expect(await screen.findByText('1 of 4 not priced yet')).toBeTruthy();
    await waitFor(() => expect(field('Asun').value).toBe('35.00'));
    fireEvent.click(screen.getByRole('button', { name: 'Save costs' }));
    expect(await screen.findByText('No costs changed.')).toBeTruthy();
    expect(sent.some((one) => one.line.startsWith('PUT'))).toBe(false);
  });

  it('keeps an untouched row priced by someone else in view while Show unpriced only is on, until Save costs', async () => {
    let menu: unknown = MENU;
    open({
      'GET /api/events/ev_1/menu': () => json({ menu }),
      'PUT /api/events/ev_1/menu/costs': () =>
        json({ menu: priced({ kids: ngn('5000.00'), asun: ngn('40.00') }) }),
    });
    await screen.findByText('2 of 4 not priced yet');
    fireEvent.click(screen.getByRole('switch', { name: 'Show unpriced only' }));

    menu = priced({ kids: ngn('5000.00') });
    menuChangedElsewhere();

    expect(await screen.findByText('1 of 4 not priced yet')).toBeTruthy();
    expect(names()).toEqual(['Jollof rice, Children’s portion', 'Asun']);
    expect(field('Jollof rice, Children’s portion').value).toBe('5,000.00');

    fireEvent.change(field('Asun'), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save costs' }));
    expect(
      await screen.findByText('Everything on the menu is priced.', { selector: '.mcost-none' }),
    ).toBeTruthy();
  });

  it('shows an untouched field’s Cost with the currency it was saved in', async () => {
    let menu: unknown = MENU;
    open({ 'GET /api/events/ev_1/menu': () => json({ menu }) });
    await screen.findByText('2 of 4 not priced yet');
    fireEvent.change(field('Jollof rice, Children’s portion'), { target: { value: '10' } });

    menu = priced({ asun: { amount: '40.00', currency: 'GBP' } });
    menuChangedElsewhere();

    expect(await screen.findByText('1 of 4 not priced yet')).toBeTruthy();
    const code = (key: string) => document.getElementById(`mcost-${key}-code`)?.textContent;
    expect(code('d_asun')).toBe('GBP');
    expect(code('d_soup')).toBe('NGN');
    expect(code('d_rice-v_kids')).toBe('NGN');
  });

  it('names a typed row taken off the menu elsewhere, and then lets the host leave without asking', async () => {
    let menu: unknown = MENU;
    open({ 'GET /api/events/ev_1/menu': () => json({ menu }) });
    await screen.findByText('2 of 4 not priced yet');
    fireEvent.change(field('Asun'), { target: { value: '40' } });

    menu = { courses: [MENU.courses[0], course('c2', 'Main', [RICE])] };
    menuChangedElsewhere();

    expect(
      await screen.findByText(
        'Asun was taken off the menu meanwhile, with the cost you typed for it.',
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Back to the menu' }));
    expect(await screen.findByRole('link', { name: 'Price the menu' })).toBeTruthy();
    expect(screen.queryByRole('alertdialog', { name: 'Leave without saving?' })).toBeNull();
  });

  it('scrolls the field that still has focus when a live removal grows Save costs over it', async () => {
    const observers = new WeakMap<Element, () => void>();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly resize: () => void) {}

        observe(target: Element) {
          observers.set(target, this.resize);
        }

        disconnect() {}
      },
    );

    try {
      let menu: unknown = MENU;
      open({ 'GET /api/events/ev_1/menu': () => json({ menu }) });
      await screen.findByText('2 of 4 not priced yet');
      const input = field('Jollof rice, Fish');
      const row = input.closest('.mcost-field') as HTMLElement;
      const save = screen.getByRole('button', { name: 'Save costs' });
      const bar = save.closest('.mcost-bar') as HTMLElement;
      const resize = observers.get(bar);
      if (resize == null) throw new Error('Expected Save costs to be observed');
      const height = vi.spyOn(bar, 'offsetHeight', 'get').mockReturnValue(77);
      const barBounds = vi
        .spyOn(bar, 'getBoundingClientRect')
        .mockReturnValue(new DOMRect(0, 123, 320, 77));
      vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 52, 320, 60));
      const scrolled = vi.fn(() => save.closest('form')?.style.getPropertyValue('--mcostBar'));
      row.scrollIntoView = scrolled;
      resize();

      fireEvent.change(field('Asun'), { target: { value: '40' } });
      input.focus();
      scrolled.mockClear();
      resize();
      expect(scrolled).not.toHaveBeenCalled();

      menu = { courses: [MENU.courses[0], course('c2', 'Main', [RICE])] };
      menuChangedElsewhere();
      await screen.findByText(
        'Asun was taken off the menu meanwhile, with the cost you typed for it.',
      );
      height.mockReturnValue(118);
      barBounds.mockReturnValue(new DOMRect(0, 82, 320, 118));
      resize();

      expect(document.activeElement).toBe(input);
      expect(scrolled).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
      expect(scrolled.mock.results[0]?.value).toBe('118px');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each([
    { order: 'before', costLeft: false },
    { order: 'after', costLeft: false },
    { order: 'before', costLeft: true },
    { order: 'after', costLeft: true },
  ])(
    'keeps the removal notice when the live update arrives $order the refusal (cost left: $costLeft)',
    async ({ order, costLeft }) => {
      let answer: () => void = () => undefined;
      const answered = new Promise<void>((done) => {
        answer = done;
      });
      let menu: unknown = MENU;
      open({
        'GET /api/events/ev_1/menu': () => json({ menu }),
        'PUT /api/events/ev_1/menu/costs': async () => {
          await answered;

          return problem(422, {
            currency: 'NGN',
            violations: [0, 1].map((index) => ({
              propertyPath: `costs.${index}.cost`,
              message: 'gone',
              code: 'not_found',
            })),
          });
        },
      });
      await screen.findByText('2 of 4 not priced yet');
      fireEvent.change(field('Pepper soup'), { target: { value: '10000' } });
      fireEvent.change(field('Asun'), { target: { value: '40' } });
      if (costLeft) fireEvent.change(field('Jollof rice, Fish'), { target: { value: '50' } });
      const save = screen.getByRole('button', { name: 'Save costs' });
      fireEvent.click(save);
      expect(save.getAttribute('aria-disabled')).toBe('true');
      const notice = '2 costs you typed were for dishes or variants taken off the menu meanwhile.';
      const kept = 'Nothing saved. What you typed is still here.';

      if (order === 'after') {
        answer();
        await screen.findByText(kept);
      }
      menu = { courses: [course('c2', 'Main', [RICE])] };
      menuChangedElsewhere();
      await screen.findByText(notice, { exact: false });
      if (order === 'before') answer();
      await waitFor(() => expect(save.getAttribute('aria-disabled')).toBeNull());

      expect(screen.getByText(costLeft ? `${notice} ${kept}` : notice)).toBeTruthy();
      expect(names()).toEqual(['Jollof rice, Fish', 'Jollof rice, Children’s portion']);
      if (costLeft) {
        expect(field('Jollof rice, Fish').value).toBe('50');
      } else {
        fireEvent.click(save);
        expect(await screen.findByText('No costs changed.')).toBeTruthy();
      }
    },
  );

  it.each([
    { failure: 'offline', order: 'before' },
    { failure: 'offline', order: 'after' },
    { failure: 'currency', order: 'before' },
    { failure: 'currency', order: 'after' },
  ])(
    'keeps the removal notice when the live update arrives $order a $failure save failure',
    async ({ failure, order }) => {
      let answer: () => void = () => undefined;
      const answered = new Promise<void>((done) => {
        answer = done;
      });
      let menu: unknown = MENU;
      open({
        'GET /api/events/ev_1/menu': () => json({ menu }),
        'PUT /api/events/ev_1/menu/costs': async () => {
          await answered;
          if (failure === 'offline') throw new TypeError('Failed to fetch');

          return problem(422, { currency: 'GBP' });
        },
      });
      await screen.findByText('2 of 4 not priced yet');
      fireEvent.change(field('Pepper soup'), { target: { value: '10000' } });
      fireEvent.change(field('Asun'), { target: { value: '40' } });
      const save = screen.getByRole('button', { name: 'Save costs' });
      fireEvent.click(save);
      expect(save.getAttribute('aria-disabled')).toBe('true');
      const notice = 'Asun was taken off the menu meanwhile, with the cost you typed for it.';
      const message =
        failure === 'offline'
          ? 'Nothing was saved. Check your connection, then press Save costs again.'
          : 'Nothing saved. What you typed is still here.';

      if (order === 'after') {
        answer();
        await screen.findByText(message);
      }
      menu = { courses: [MENU.courses[0], course('c2', 'Main', [RICE])] };
      menuChangedElsewhere();
      await screen.findByText(notice, { exact: false });
      if (order === 'before') answer();

      expect(await screen.findByText(`${notice} ${message}`)).toBeTruthy();
      expect(screen.queryByRole('textbox', { name: 'Asun' })).toBeNull();
      expect(field('Pepper soup').value).toBe('10000');
    },
  );

  it('asks before leaving with a changed field, and not when nothing changed', async () => {
    open({});
    await screen.findByText('2 of 4 not priced yet');
    fireEvent.change(field('Asun'), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('link', { name: 'Back to the menu' }));
    expect(await screen.findByRole('alertdialog', { name: 'Leave without saving?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(field('Asun').value).toBe('40');

    fireEvent.change(field('Asun'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('link', { name: 'Back to the menu' }));
    expect(await screen.findByRole('link', { name: 'Price the menu' })).toBeTruthy();
    expect(screen.queryByRole('alertdialog', { name: 'Leave without saving?' })).toBeNull();
  });

  it('leaves without asking when Back was pressed during a save that left nothing unsaved', async () => {
    let answer: () => void = () => undefined;
    const answered = new Promise<void>((done) => {
      answer = done;
    });
    open({
      'PUT /api/events/ev_1/menu/costs': async () => {
        await answered;

        return json({ menu: priced({ asun: ngn('40.00') }) });
      },
    });
    await screen.findByText('2 of 4 not priced yet');
    fireEvent.change(field('Asun'), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save costs' }));
    fireEvent.click(screen.getByRole('link', { name: 'Back to the menu' }));
    answer();

    expect(await screen.findByRole('link', { name: 'Price the menu' })).toBeTruthy();
    expect(screen.queryByRole('alertdialog', { name: 'Leave without saving?' })).toBeNull();
  });

  it('asks before leaving when Back was pressed during a save that was refused', async () => {
    let answer: () => void = () => undefined;
    const answered = new Promise<void>((done) => {
      answer = done;
    });
    open({
      'PUT /api/events/ev_1/menu/costs': async () => {
        await answered;

        return problem(409, { type: 'https://soirely.com/errors/menu_event_over' });
      },
    });
    await screen.findByText('2 of 4 not priced yet');
    fireEvent.change(field('Asun'), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save costs' }));
    fireEvent.click(screen.getByRole('link', { name: 'Back to the menu' }));
    answer();

    expect(await screen.findByRole('alertdialog', { name: 'Leave without saving?' })).toBeTruthy();
    expect(field('Asun').value).toBe('40');
  });

  it('keeps the page and what was typed when a reload behind it fails', async () => {
    let fails = false;
    open({
      'GET /api/events/ev_1/menu': () =>
        fails
          ? problem(500, { type: 'https://soirely.com/errors/internal' })
          : json({ menu: MENU }),
    });
    await screen.findByText('2 of 4 not priced yet');
    fireEvent.change(field('Asun'), { target: { value: '40' } });

    fails = true;
    menuChangedElsewhere();

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Save costs' })).not.toBeNull(),
    );
    await new Promise((later) => setTimeout(later, 50));
    expect(field('Asun').value).toBe('40');
  });

  it('says the menu has no dishes yet, with the way back to it', async () => {
    open({
      'GET /api/events/ev_1/menu': () => json({ menu: { courses: [course('c3', 'Drinks', [])] } }),
    });

    expect(await screen.findByText('No dishes on this menu yet.')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save costs' })).toBeNull();
    const back = screen.getAllByRole('link', { name: 'Back to the menu' });
    expect(back.map((one) => one.getAttribute('href'))).toEqual([
      '/app/events/ev_1/menu',
      '/app/events/ev_1/menu',
    ]);
  });

  it('is a page that does not exist without budget.read', async () => {
    open({}, { permissions: OWNER_PERMISSIONS.filter((one) => one !== 'budget.read') });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'This page does not exist' }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save costs' })).toBeNull();
    expect(screen.queryByText('No cost yet')).toBeNull();
  });

  it('is a page that does not exist without menu.manage', async () => {
    open({}, { permissions: OWNER_PERMISSIONS.filter((one) => one !== 'menu.manage') });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'This page does not exist' }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save costs' })).toBeNull();
  });
});

describe('Price the menu on the Menu (sc-164045)', () => {
  it('opens Costs for a member who can edit the menu and see budgets', async () => {
    open({}, { at: '/app/events/ev_1/menu' });

    const link = await screen.findByRole('link', { name: 'Price the menu' });
    expect(link.getAttribute('href')).toBe('/app/events/ev_1/menu/costs');
  });

  it('is not there while the menu has no dishes', async () => {
    open(
      {
        'GET /api/events/ev_1/menu': () =>
          json({ menu: { courses: [course('c3', 'Drinks', [])] } }),
      },
      { at: '/app/events/ev_1/menu' },
    );
    await screen.findByText('Drinks');
    expect(screen.queryByRole('link', { name: 'Price the menu' })).toBeNull();
  });

  it.each(['budget.read', 'menu.manage'])('is not there without %s', async (withheld) => {
    open(
      {},
      {
        at: '/app/events/ev_1/menu',
        permissions: OWNER_PERMISSIONS.filter((one) => one !== withheld),
      },
    );
    await screen.findByText('Pepper soup');
    expect(screen.queryByRole('link', { name: 'Price the menu' })).toBeNull();
  });
});
