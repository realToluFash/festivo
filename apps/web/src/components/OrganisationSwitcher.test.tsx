import { readFileSync } from 'node:fs';
import { rememberedEntry, rememberedFor } from '@soirely/domain';
import { join } from 'node:path';

import type { Membership } from '@soirely/api-client';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, RouterProvider, createMemoryRouter } from 'react-router';

import type { WaitingInvitations } from '../invitations.ts';
import { __setSessionState, adoptAccount } from '../session.ts';
import { membership } from '../test-memberships.ts';
import { BREAKS_ANYWHERE } from '../test-wrapping.ts';
import { routes } from '../routes/index.tsx';
import { STYLES, cssRule } from '../test-styles.ts';
import { OrganisationSwitcher } from './OrganisationSwitcher.tsx';

const MENU_STYLES = readFileSync(join(import.meta.dirname, 'orgMenu.css'), 'utf8');
const IRE = membership({ id: 'org_1', name: 'Ìrè Events' });
const OKAFOR = membership({
  id: 'org_2',
  name: 'Okafor Family',
  role: { id: 'role_2', seededAs: 'member', name: null },
});

function inTwo(): void {
  __setSessionState({
    status: 'signedIn',
    session: {
      name: 'Folake Adeyemi',
      email: 'folake@ire.events',
      verified: true,
      complete: true,
      awaiting: null,
      providers: [],
      userId: 'u1',
      needsOrganisation: false,
      hasPassword: true,
      organisation: IRE,
      organisations: [IRE, OKAFOR],
      organisationCountry: null,
      timezone: null,
      waitingFor: null,
    },
  });
}

function inOne(): void {
  __setSessionState({
    status: 'signedIn',
    session: {
      name: 'Folake',
      email: 'f@ire.events',
      verified: true,
      complete: true,
      awaiting: null,
      providers: [],
      userId: 'u1',
      needsOrganisation: false,
      hasPassword: true,
      organisation: IRE,
      organisations: [IRE],
      organisationCountry: null,
      timezone: null,
      waitingFor: null,
    },
  });
}

function json(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

/** POST /api/orgs answers `created`; anything else the shell asks for on the way is empty. */
function creating(created: () => Response | Promise<Response>) {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) =>
      init?.method === 'POST' && new URL(String(input)).pathname === '/api/orgs'
        ? created()
        : json({ invitations: [] }, 200),
    );
}

/** GET /api/join-offers answers that the account is not managed, so the walk opens on its name (sc-563); anything else the shell asks for is empty. */
function notManaged() {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input) =>
      new URL(String(input)).pathname === '/api/join-offers'
        ? json({ domain: null, offers: [], request: null, managed: null }, 200)
        : json({ invitations: [] }, 200),
    );
}

/** The walk opens once the account is known not to be managed (sc-563). */
async function openCreate(): Promise<void> {
  at('/app');
  fireEvent.click(screen.getByRole('button', { name: /Organisation: Ìrè Events/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Create an organisation' }));
  await screen.findByRole('dialog', { name: 'Create an organisation' });
}

function at(path: string) {
  return render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
}

const OFFER_TILE = 'Ìrè Events Kitchen, You can ask to join';

/** The offer waits behind its tile in the open menu; pressing it opens its panel. */
async function openOffer(): Promise<HTMLElement> {
  const tile = await screen.findByRole('button', { name: OFFER_TILE });
  fireEvent.click(tile);

  return tile;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('switching organisation', () => {
  it("lists each organisation with the caller's role, and marks the current one with a word", () => {
    inTwo();
    at('/app');

    fireEvent.click(screen.getByRole('button', { name: /Switch organisation/ }));

    const list = screen.getByRole('listbox', { name: 'Your organisations' });
    const [ire, okafor] = within(list).getAllByRole('option');

    expect(ire?.getAttribute('aria-selected')).toBe('true');
    expect(ire?.textContent).toMatch(/Your role · Owner.*Current/);
    expect(okafor?.textContent).toMatch(/Okafor Family.*Your role · Member/);
    expect(screen.getByText('Soirely remembers your choice on this device.')).toBeDefined();
  });

  it('switches, says so, and remembers the choice on this device', () => {
    inTwo();
    at('/app');

    fireEvent.click(screen.getByRole('button', { name: /Switch organisation/ }));
    fireEvent.click(screen.getByRole('option', { name: /Okafor Family/ }));

    expect(screen.getByRole('status').textContent).toMatch(/Now working in Okafor Family\./);
    expect(
      screen.getByRole('button', { name: /Organisation: Okafor Family, your role Member/ }),
    ).toBeDefined();
    expect(rememberedFor(window.localStorage.getItem('soirely.organisation'), 'u1')).toBe('org_2');
  });

  it('takes Close this notice on a sign-in rules notice above it to "Now working in"', () => {
    const changed = {
      ...OKAFOR,
      signInRules: { ...OKAFOR.signInRules, changedAt: '2026-10-20T09:00:00+00:00' },
    };
    __setSessionState({
      status: 'signedIn',
      session: {
        name: 'Folake Adeyemi',
        email: 'folake@ire.events',
        verified: true,
        complete: true,
        awaiting: null,
        providers: [],
        userId: 'u1',
        needsOrganisation: false,
        hasPassword: true,
        organisation: IRE,
        organisations: [IRE, changed],
        organisationCountry: null,
        timezone: null,
        waitingFor: null,
      },
    });
    at('/app');

    fireEvent.click(screen.getByRole('button', { name: /Switch organisation/ }));
    fireEvent.click(screen.getByRole('option', { name: /Okafor Family/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Close this notice' }));

    expect(document.activeElement).toBe(screen.getByText('Now working in Okafor Family.'));
  });

  it('opens on the organisation this device chose last time', async () => {
    window.localStorage.setItem('soirely.organisation', rememberedEntry('acc_1', 'org_2'));
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ organisations: [IRE, OKAFOR] }), { status: 200 }),
    );

    await adoptAccount({
      id: 'acc_1',
      name: 'Folake Adeyemi',
      businessName: null,
      countryCode: null,
      organisationCountry: null,
      locale: 'en',
      timezone: null,
      verified: true,
      complete: true,
      needsOrganisation: false,
      hasPassword: true,
      twoFactorSetupPrompt: false,
      colourScheme: null,
      waitingFor: null,
      providers: [],
      emailAddresses: [{ id: 'a1', address: 'folake@ire.events', verified: true, primary: true }],
      phoneNumbers: [],
      outsideEvents: [],
      signedOutAt: null,
    });
    at('/app');

    expect(screen.getByRole('button', { name: /Organisation: Okafor Family/ })).toBeDefined();
  });

  it('opens for somebody in one organisation, so creating another can be reached', () => {
    inOne();
    at('/app');

    fireEvent.click(
      screen.getByRole('button', { name: /Organisation: Ìrè Events, your role Owner/ }),
    );

    expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Create an organisation' })).toBeDefined();
  });
});

function pausedIn(organisations: Membership[]): void {
  const { id, name, countryCode, currency, timezone, contactAddress, locale, plan, subscription } =
    membership({
      id: 'org_3',
      name: 'Lagos Weddings',
    });
  __setSessionState({
    status: 'signedIn',
    session: {
      name: 'Folake Adeyemi',
      email: 'folake@ire.events',
      verified: true,
      complete: true,
      awaiting: null,
      providers: [],
      userId: 'u1',
      needsOrganisation: false,
      hasPassword: true,
      organisation: organisations[0] ?? null,
      organisations,
      organisationCountry: null,
      timezone: null,
      waitingFor: null,
      pausedIn: {
        id,
        name,
        countryCode,
        currency,
        timezone,
        contactAddress,
        plan,
        subscription,
        features: [],
        locale,
        suspension: {
          reason: 'address_gone',
          domain: 'lagosweddings.ng',
          since: { at: '2026-10-16T08:40:00+00:00', written: 'Friday, Oct 16 at 09:40 WAT' },
          removesAt: null,
          onlyOwner: false,
        },
        ownerClaim: null,
      },
    },
  });
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ invitations: [] }, 200));
}

describe('switching away from a paused organisation (sc-564)', () => {
  it('opens the switcher with nothing marked current, then works in the one chosen', () => {
    pausedIn([IRE, OKAFOR]);
    at('/app');

    fireEvent.click(screen.getByRole('button', { name: 'Switch organisation' }));

    const options = within(
      screen.getByRole('listbox', { name: 'Your organisations' }),
    ).getAllByRole('option');
    expect(options.map((option) => option.getAttribute('aria-selected'))).toEqual([
      'false',
      'false',
    ]);

    fireEvent.click(screen.getByRole('option', { name: /Ìrè Events/ }));

    expect(screen.getByRole('status').textContent).toMatch(/Now working in Ìrè Events\./);
    expect(screen.queryByRole('button', { name: 'Switch organisation' })).toBeNull();
  });

  it('with one other organisation, works in it and takes focus to the line that says so', () => {
    pausedIn([IRE]);
    at('/app');

    fireEvent.click(screen.getByRole('button', { name: 'Switch organisation' }));

    const switched = screen.getByText('Now working in Ìrè Events.');
    expect(document.activeElement).toBe(switched.closest('.sw-notice'));
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe("a paused member's pill (sc-85513)", () => {
  const PAUSED_PILL = 'Organisation: Lagos Weddings, access paused. Switch organisation';

  function pill(): HTMLElement {
    return screen.getByRole('button', { name: PAUSED_PILL });
  }

  it.each(['/app', '/app/events', '/app/calendar', '/app/settings', '/app/account'])(
    'names the paused organisation, not the one the session falls back on, at %s',
    (path) => {
      pausedIn([IRE, OKAFOR]);
      at(path);

      expect(pill().textContent).toContain('Lagos Weddings');
      expect(screen.queryByRole('button', { name: /Organisation: Ìrè Events/ })).toBeNull();
    },
  );

  it('opens on Down arrow without listing the paused organisation, none current, and works in the one chosen', async () => {
    pausedIn([IRE, OKAFOR]);
    at('/app');

    fireEvent.keyDown(pill(), { key: 'ArrowDown' });

    const options = within(
      screen.getByRole('listbox', { name: 'Your organisations' }),
    ).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual([
      expect.stringContaining('Ìrè Events'),
      expect.stringContaining('Okafor Family'),
    ]);
    expect(options.map((option) => option.getAttribute('aria-selected'))).toEqual([
      'false',
      'false',
    ]);

    fireEvent.click(screen.getByRole('option', { name: /Okafor Family/ }));

    expect(screen.getByRole('status').textContent).toMatch(/Now working in Okafor Family\./);
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /Organisation: Okafor Family, your role Member/ }),
      ).toBeDefined(),
    );
  });

  it('with nowhere else to go, still draws the pill, and the switcher lists none and ends with Create an organisation', async () => {
    pausedIn([]);
    notManaged();
    at('/app');

    fireEvent.keyDown(pill(), { key: 'ArrowDown' });

    expect(screen.queryByRole('listbox')).toBeNull();
    const create = screen.getByRole('button', { name: 'Create an organisation' });
    expect(document.activeElement).toBe(create);

    fireEvent.click(create);
    expect(await screen.findByRole('dialog', { name: 'Create an organisation' })).toBeDefined();
  });

  it('with nowhere else to go, creating an organisation leaves the paused page for the new one', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
    const created = membership({ id: 'org_9', name: 'Lagos Supper Club' });
    pausedIn([]);
    creating(() => json({ organisation: created }, 201));
    const { container } = at('/app');
    expect(container.querySelector('.access-paused')).not.toBeNull();

    fireEvent.keyDown(pill(), { key: 'ArrowDown' });
    fireEvent.click(screen.getByRole('button', { name: 'Create an organisation' }));
    const walk = await screen.findByRole('dialog', { name: 'Create an organisation' });
    fireEvent.change(within(walk).getByLabelText('Organisation name'), {
      target: { value: 'Lagos Supper Club' },
    });
    fireEvent.click(within(walk).getByRole('button', { name: 'Continue' }));
    fireEvent.click(within(walk).getByRole('button', { name: 'Continue' }));
    fireEvent.click(within(walk).getByRole('button', { name: 'Create organisation' }));

    expect(await screen.findByText('Now working in Lagos Supper Club.')).toBeDefined();
    expect(container.querySelector('.access-paused')).toBeNull();
    expect(screen.queryByRole('button', { name: PAUSED_PILL })).toBeNull();
    expect(
      screen.getByRole('button', { name: /Organisation: Lagos Supper Club, your role Owner/ }),
    ).toBeDefined();
  });

  it('opens the same switcher from the card’s Switch organisation', () => {
    pausedIn([IRE, OKAFOR]);
    at('/app');

    fireEvent.click(screen.getByRole('button', { name: 'Switch organisation' }));

    expect(pill().getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('listbox', { name: 'Your organisations' })).toBeDefined();
  });

  it.each([
    [1, `${PAUSED_PILL}. 1 invitation waiting`],
    [2, `${PAUSED_PILL}. 2 invitations waiting`],
  ])('with %i invitations waiting, ends its label with them', (count, label) => {
    const invitation = (n: number) => ({
      id: `inv_${n}`,
      organisation: { id: `org_i${n}`, name: `Invited ${n}` },
      role: null,
    });
    const waiting = {
      invitations: Array.from({ length: count }, (_, n) => invitation(n)),
      outcomes: {},
      firstJoined: null,
      answer: vi.fn(),
    } as unknown as WaitingInvitations;

    render(
      <MemoryRouter>
        <OrganisationSwitcher
          current={IRE}
          paused={{ id: 'org_3', name: 'Lagos Weddings' }}
          organisations={[IRE]}
          waiting={waiting}
          onSwitch={() => {}}
          onCreate={() => {}}
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: label })).toBeDefined();
  });
});

describe('a 100-character name (sc-486)', () => {
  const SPACED = 'Adeyemi Okafor Events '.repeat(5).slice(0, 99).concat('X');
  const WORD = 'A'.repeat(100);

  function inLong(name: string): void {
    const long = membership({ id: 'org_3', name });

    __setSessionState({
      status: 'signedIn',
      session: {
        name: 'Folake Adeyemi',
        email: 'folake@ire.events',
        verified: true,
        complete: true,
        awaiting: null,
        providers: [],
        userId: 'u1',
        needsOrganisation: false,
        hasPassword: true,
        organisation: long,
        organisations: [long, OKAFOR],
        organisationCountry: null,
        timezone: null,
        waitingFor: null,
      },
    });
  }

  it.each([
    ['with spaces', SPACED],
    ['with none', WORD],
  ])('keeps the whole name, %s, as the accessible name and the hover title at 320px', (_, name) => {
    expect(name).toHaveLength(100);
    window.innerWidth = 320;
    inLong(name);
    at('/app');

    const trigger = screen.getByRole('button', { name: /Switch organisation/ });

    expect(trigger.getAttribute('aria-label')).toContain(name);
    fireEvent.click(trigger);

    const [current] = within(screen.getByRole('listbox')).getAllByRole('option');

    expect(current?.textContent).toContain(name);
    expect(screen.getAllByTitle(name)).toHaveLength(1);
  });

  it('wraps it whole in the trigger and every row, never cut with an ellipsis (sc-26270)', () => {
    expect(cssRule('.org-name,\n.org-role')).toMatch(/overflow-wrap: anywhere;/u);
    expect(cssRule('.org-name,\n.org-role')).not.toMatch(/ellipsis|nowrap/u);
    expect(cssRule('.org-naming')).toMatch(/min-width: 0;/u);
  });

  it("keeps the name and its line free of a paragraph's margins (sc-29066)", () => {
    expect(cssRule('.org-name,\n.org-role')).toMatch(/margin: 0;/u);
  });

  it("keeps the menu's own lines free of a paragraph's margins, outside Today's page too (sc-563)", () => {
    expect(MENU_STYLES).toMatch(/:where\(\.sw-menu\) :is\(h2, h3, p\) \{\s*margin: 0;/u);
  });

  it('never lets the frame grow past the viewport, nor the open list', () => {
    expect(cssRule('.shell')).toMatch(
      /grid-template-columns: var\(--todaySide\) minmax\(0, 1fr\);/u,
    );
    expect(STYLES).toMatch(/\.shell \{[^}]*grid-template-columns: minmax\(0, 1fr\) auto;/u);
    expect(MENU_STYLES).toMatch(/\.sw-menu \{[^}]*width: min\(500px, 100vw - 24px\);/u);
  });

  it("draws the switcher's tiles without a browser button's border", () => {
    expect(MENU_STYLES).toMatch(/\.sw-cell \{[^}]*border: 0;/u);
  });

  it('breaks a long word in any paragraph, heading, list, definition, button, label or span, and in a notice', () => {
    expect(BREAKS_ANYWHERE.split(', ')).toEqual([
      'h1',
      'h2',
      'h3',
      'p',
      'dt',
      'dd',
      'li',
      'button',
      'label',
      'span',
    ]);
    expect(cssRule('.notice')).toMatch(/overflow-wrap: anywhere;/u);
  });
});

describe('creating an organisation from the switcher (sc-30412)', () => {
  function walk(): HTMLElement {
    return screen.getByRole('dialog', { name: 'Create an organisation' });
  }

  function toReady(name: string): void {
    fireEvent.change(within(walk()).getByLabelText('Organisation name'), {
      target: { value: name },
    });
    fireEvent.click(within(walk()).getByRole('button', { name: 'Continue' }));
    fireEvent.click(within(walk()).getByRole('button', { name: 'Continue' }));
  }

  it('opens the walk on the name, Step 1 of 3, the tile a dashed plus', async () => {
    notManaged();
    inOne();
    await openCreate();

    expect(document.activeElement).toBe(within(walk()).getByLabelText('Organisation name'));
    expect(within(walk()).getByText('Step 1 of 3')).toBeDefined();
    expect(within(walk()).getByRole('heading', { level: 1 }).textContent).toBe('What’s it called?');
  });

  it('opens the country on the device’s, and on Ready says the defaults with the primary email', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
    notManaged();
    inOne();
    await openCreate();

    fireEvent.change(within(walk()).getByLabelText('Organisation name'), {
      target: { value: 'Supper' },
    });
    fireEvent.click(within(walk()).getByRole('button', { name: 'Continue' }));
    expect(
      within(walk())
        .getAllByRole('option', { name: /^United Kingdom/ })[0]
        ?.getAttribute('aria-selected'),
    ).toBe('true');

    fireEvent.click(within(walk()).getByRole('button', { name: 'Continue' }));
    expect(
      within(walk()).getByText(/contact address is your primary email, f@ire\.events\./),
    ).toBeDefined();
  });

  it('asks for a country when this device named none', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue([]);
    notManaged();
    inOne();
    await openCreate();

    toReady('Supper');

    expect(within(walk()).getByRole('alert').textContent).toBe('Choose a country.');
  });

  it('sends the name, country and device timezone, then works in the new one and says so', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
    const created = membership({ id: 'org_9', name: 'Lagos Supper Club' });
    const fetch = creating(() => json({ organisation: created }, 201));
    inOne();
    await openCreate();

    toReady('  Lagos Supper Club ');
    fireEvent.click(within(walk()).getByRole('button', { name: 'Create organisation' }));

    expect(await screen.findByText('Now working in Lagos Supper Club.')).toBeDefined();
    const [url, init] = fetch.mock.calls.find(([, sent]) => sent?.method === 'POST') ?? [];
    expect(new URL(String(url)).pathname).toBe('/api/orgs');
    expect(JSON.parse(String(init?.body))).toEqual({
      name: 'Lagos Supper Club',
      countryCode: 'GB',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      termsAccepted: null,
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: /Organisation: Lagos Supper Club, your role Owner/ }),
    );
    expect(rememberedFor(window.localStorage.getItem('soirely.organisation'), 'u1')).toBe('org_9');
  });

  describe('the Terms at founding (sc-150522)', () => {
    function published(created: () => Response) {
      return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const path = new URL(String(input)).pathname;

        if (path === '/api/terms') return json({ effectiveOn: '2027-01-15' }, 200);
        if (init?.method === 'POST' && path === '/api/orgs') return created();

        return path === '/api/join-offers'
          ? json({ domain: null, offers: [], request: null, managed: null }, 200)
          : json({ invitations: [] }, 200);
      });
    }

    it('says over Create organisation that creating it accepts the Terms, Terms opening /terms in a new tab', async () => {
      vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
      published(() => json({}, 500));
      inOne();
      await openCreate();

      toReady('  Lagos Supper Club ');

      const line = await within(walk()).findByText(/you accept Soirely’s/);
      expect(line.textContent).toBe(
        'By creating Lagos Supper Club, you accept Soirely’s Terms (opens in a new tab) for it, including their Data Processing Agreement.',
      );
      const terms = within(line).getByRole('link', { name: 'Terms (opens in a new tab)' });
      expect(terms.getAttribute('href')).toBe('/terms');
      expect(terms.getAttribute('target')).toBe('_blank');
      const create = within(walk()).getByRole('button', { name: 'Create organisation' });
      expect(create.getAttribute('aria-describedby')).toBe(line.id);
      expect(line.nextElementSibling?.contains(create)).toBe(true);
    });

    it.each([
      ['I <3 Parties'],
      ['Smith <Events> Co'],
      ['Love <terms>x</terms>'],
      ['{{organisation}} & Co'],
    ])('keeps a name that reads as markup as typed: %s', async (name) => {
      vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
      published(() => json({}, 500));
      inOne();
      await openCreate();

      toReady(name);

      const line = await within(walk()).findByText(/you accept Soirely’s/);
      expect(line.textContent).toBe(
        `By creating ${name}, you accept Soirely’s Terms (opens in a new tab) for it, including their Data Processing Agreement.`,
      );
      expect(within(line).getAllByRole('link')).toHaveLength(1);
    });

    it('reads the Terms afresh each time the walk opens', async () => {
      vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
      let effectiveOn: string | null = null;
      const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const path = new URL(String(input)).pathname;

        if (path === '/api/terms') return json({ effectiveOn }, 200);
        if (init?.method === 'POST' && path === '/api/orgs')
          return json(
            { organisation: membership({ id: 'org_9', name: 'Lagos Supper Club' }) },
            201,
          );

        return path === '/api/join-offers'
          ? json({ domain: null, offers: [], request: null, managed: null }, 200)
          : json({ invitations: [] }, 200);
      });
      inOne();
      await openCreate();
      toReady('Lagos Supper Club');
      await waitFor(() =>
        expect(
          fetch.mock.calls.filter(([input]) => String(input).includes('/api/terms')),
        ).toHaveLength(1),
      );
      expect(within(walk()).queryByText(/you accept Soirely’s/)).toBeNull();
      fireEvent.click(within(walk()).getByRole('button', { name: 'Cancel' }));
      fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

      effectiveOn = '2027-01-15';
      fireEvent.click(screen.getByRole('button', { name: /Organisation: Ìrè Events/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Create an organisation' }));
      await screen.findByRole('dialog', { name: 'Create an organisation' });
      toReady('Lagos Supper Club');
      await within(walk()).findByText(/you accept Soirely’s/);
      fireEvent.click(within(walk()).getByRole('button', { name: 'Create organisation' }));

      expect(await screen.findByText('Now working in Lagos Supper Club.')).toBeDefined();
      const [, sent] = fetch.mock.calls.find(([, made]) => made?.method === 'POST') ?? [];
      expect(JSON.parse(String(sent?.body))).toMatchObject({ termsAccepted: '2027-01-15' });
    });

    it('founds nothing on a press for older Terms, then shows the line and founds on the next press for the Terms the refusal named (sc-158263)', async () => {
      vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
      let presses = 0;
      const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const path = new URL(String(input)).pathname;

        if (path === '/api/terms') return json({}, 500);
        if (init?.method === 'POST' && path === '/api/orgs')
          return ++presses === 1
            ? json(
                {
                  type: 'https://soirely.com/errors/terms_not_accepted',
                  title: 'The Terms in force were not accepted.',
                  status: 409,
                  termsInForce: '2027-01-15',
                },
                409,
              )
            : json({ organisation: membership({ id: 'org_9', name: 'Lagos Supper Club' }) }, 201);

        return path === '/api/join-offers'
          ? json({ domain: null, offers: [], request: null, managed: null }, 200)
          : json({ invitations: [] }, 200);
      });
      inOne();
      await openCreate();
      toReady('Lagos Supper Club');
      expect(within(walk()).queryByText(/you accept Soirely’s/)).toBeNull();
      fireEvent.click(within(walk()).getByRole('button', { name: 'Create organisation' }));

      const told = await within(walk()).findByText(
        'Nothing was created. Creating your organisation accepts Soirely’s Terms, so check them, then try again.',
      );
      const line = within(walk()).getByText(/you accept Soirely’s/);
      expect(told.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      const create = within(walk()).getByRole('button', { name: 'Create organisation' });
      expect(line.nextElementSibling?.contains(create)).toBe(true);
      expect(within(walk()).queryByText(/did not work/)).toBeNull();

      fireEvent.click(create);

      expect(await screen.findByText('Now working in Lagos Supper Club.')).toBeDefined();
      const posts = fetch.mock.calls.filter(([, made]) => made?.method === 'POST');
      expect(posts.map(([, made]) => JSON.parse(String(made?.body)).termsAccepted)).toEqual([
        null,
        '2027-01-15',
      ]);
    });

    it('shows the line on Ready alone', async () => {
      published(() => json({}, 500));
      inOne();
      await openCreate();
      await waitFor(() =>
        expect(globalThis.fetch).toHaveBeenCalledWith(
          expect.stringContaining('/api/terms'),
          expect.anything(),
        ),
      );

      expect(within(walk()).queryByText(/you accept Soirely’s/)).toBeNull();
    });

    it('sends the Terms it showed with the organisation', async () => {
      vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
      const fetch = published(() =>
        json({ organisation: membership({ id: 'org_9', name: 'Lagos Supper Club' }) }, 201),
      );
      inOne();
      await openCreate();

      toReady('Lagos Supper Club');
      await within(walk()).findByText(/you accept Soirely’s/);
      fireEvent.click(within(walk()).getByRole('button', { name: 'Create organisation' }));

      expect(await screen.findByText('Now working in Lagos Supper Club.')).toBeDefined();
      const [, init] = fetch.mock.calls.find(([, sent]) => sent?.method === 'POST') ?? [];
      expect(JSON.parse(String(init?.body))).toMatchObject({ termsAccepted: '2027-01-15' });
    });

    it('shows no line while the Terms are not published, and accepts none', async () => {
      vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
      const fetch = creating(() =>
        json({ organisation: membership({ id: 'org_9', name: 'Lagos Supper Club' }) }, 201),
      );
      fetch.mockImplementation(async (input, init) => {
        const path = new URL(String(input)).pathname;

        if (path === '/api/terms') return json({ effectiveOn: null }, 200);
        if (init?.method === 'POST' && path === '/api/orgs')
          return json(
            { organisation: membership({ id: 'org_9', name: 'Lagos Supper Club' }) },
            201,
          );

        return json({ invitations: [] }, 200);
      });
      inOne();
      await openCreate();

      toReady('Lagos Supper Club');
      await waitFor(() =>
        expect(fetch).toHaveBeenCalledWith(
          expect.stringContaining('/api/terms'),
          expect.anything(),
        ),
      );
      expect(within(walk()).queryByText(/you accept Soirely’s/)).toBeNull();
    });
  });

  it('keeps Tab and Shift+Tab inside the walk', async () => {
    notManaged();
    inOne();
    await openCreate();

    const cancel = within(walk()).getByRole('button', { name: 'Cancel' });
    const goOn = within(walk()).getByRole('button', { name: 'Continue' });

    goOn.focus();
    fireEvent.keyDown(goOn, { key: 'Tab' });
    expect(document.activeElement).toBe(cancel);

    fireEvent.keyDown(cancel, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(goOn);
  });

  it('returns focus to the switcher button on Cancel and on Escape, with nothing created', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    inOne();
    await openCreate();

    fireEvent.click(within(walk()).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: /Organisation: Ìrè Events/ }),
    );

    fireEvent.click(screen.getByRole('button', { name: /Organisation: Ìrè Events/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Create an organisation' }));
    await screen.findByRole('dialog', { name: 'Create an organisation' });
    fireEvent.keyDown(within(walk()).getByLabelText('Organisation name'), { key: 'Escape' });

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: /Organisation: Ìrè Events/ }),
    );
    expect(fetch.mock.calls.some(([, sent]) => sent?.method === 'POST')).toBe(false);
  });
});

describe('a managed account (sc-563)', () => {
  const MANAGED = {
    domain: 'ire.events',
    organisation: { id: 'org_1', name: 'Ìrè Events' },
    message: 'Your ire.events address is managed by Ìrè Events, so you can only be a member there.',
  };

  it('reads the refusal in the walk’s place, with Close and no way to create', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      new URL(String(input)).pathname === '/api/join-offers'
        ? new Response(
            JSON.stringify({ domain: 'ire.events', offers: [], request: null, managed: MANAGED }),
            {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            },
          )
        : new Response(JSON.stringify({ invitations: [] }), { status: 200 }),
    );
    inOne();
    await openCreate();

    const dialog = screen.getByRole('dialog', { name: 'Create an organisation' });
    expect(within(dialog).getByRole('heading', { name: 'Managed by Ìrè Events' })).toBeDefined();
    expect(within(dialog).getByText(MANAGED.message)).toBeDefined();
    expect(within(dialog).getByText('Access to a single event still works.')).toBeDefined();
    expect(
      within(dialog).getByRole('link', { name: 'Change your main email address' }),
    ).toBeDefined();
    expect(within(dialog).queryByLabelText('Organisation name')).toBeNull();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('an organisation at the domain of the address (sc-561)', () => {
  function offering() {
    const sent: { method: string; path: string }[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const method = init?.method ?? 'GET';
      const path = new URL(String(input)).pathname;
      sent.push({ method, path });

      if (path === '/api/join-offers') {
        return new Response(
          JSON.stringify({
            domain: 'ire.events',
            offers: [{ id: 'org_3', name: 'Ìrè Events Kitchen' }],
            request: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (path === '/api/join-offers/org_3/ask') {
        return new Response(
          JSON.stringify({
            request: {
              organisation: { id: 'org_3', name: 'Ìrè Events Kitchen' },
              askedAt: '2026-10-19T10:00:00+00:00',
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (path === '/api/join-offers/org_3/dismiss') return new Response(null, { status: 204 });

      return new Response(JSON.stringify({ invitations: [] }), { status: 200 });
    });

    return sent;
  }

  it('offers it in the switcher, and asks', async () => {
    offering();
    inTwo();
    at('/app');

    fireEvent.click(await screen.findByRole('button', { name: /Switch organisation/ }));
    const tile = await openOffer();

    expect(tile.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('group', { name: 'Ìrè Events Kitchen uses Soirely' })).toBeDefined();
    expect(
      screen.getByText(
        'Your address is at ire.events, so you can ask to join. Somebody there approves you before you see anything.',
      ),
    ).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Ask to join Ìrè Events Kitchen' }));

    expect(
      await screen.findByText('we’ll email folake@ire.events when they answer.', { exact: false }),
    ).toBeDefined();
  });

  it('hides it for good on Not now', async () => {
    const sent = offering();
    inTwo();
    at('/app');

    fireEvent.click(await screen.findByRole('button', { name: /Switch organisation/ }));
    await openOffer();
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));

    expect(screen.queryByRole('button', { name: OFFER_TILE })).toBeNull();
    expect(screen.queryByText('Ìrè Events Kitchen uses Soirely')).toBeNull();
    await waitFor(() =>
      expect(sent.some((request) => request.path === '/api/join-offers/org_3/dismiss')).toBe(true),
    );
  });
});

describe('where focus goes as the switcher closes (sc-11369)', () => {
  function switcherButton(name = 'Ìrè Events'): HTMLElement {
    return screen.getByRole('button', { name: new RegExp(`^Organisation: ${name}`) });
  }

  function quiet(): void {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ invitations: [] }, 200));
  }

  it('puts focus back on its button when closed with Escape', () => {
    quiet();
    inTwo();
    at('/app');

    fireEvent.click(switcherButton());
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.activeElement).toBe(switcherButton());
    expect(switcherButton().getAttribute('aria-label')).toBe(
      'Organisation: Ìrè Events, your role Owner. Switch organisation',
    );
  });

  it('puts focus back on its button when the current organisation is picked', () => {
    quiet();
    inTwo();
    at('/app');

    fireEvent.click(switcherButton());
    fireEvent.click(screen.getByRole('option', { name: /Ìrè Events/ }));

    expect(document.activeElement).toBe(switcherButton());
  });

  it('leaves focus where a click outside puts it', () => {
    quiet();
    inTwo();
    at('/app');

    fireEvent.click(switcherButton());
    fireEvent.mouseDown(document.body);

    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it('puts focus on its button, naming the organisation picked, and still says the switch', async () => {
    quiet();
    inTwo();
    at('/app');

    fireEvent.click(switcherButton());
    fireEvent.click(screen.getByRole('option', { name: /Okafor Family/ }));

    await waitFor(() => expect(document.activeElement).toBe(switcherButton('Okafor Family')));
    expect(screen.getByRole('status').textContent).toMatch(/Now working in Okafor Family\./);
  });

  it('forgets the organisation picked once focus goes elsewhere, as on Keep editing', () => {
    const waiting = {
      invitations: [],
      outcomes: {},
      firstJoined: null,
      answer: vi.fn(),
    } as unknown as WaitingInvitations;
    const switcher = (current: Membership) => (
      <MemoryRouter>
        <OrganisationSwitcher
          current={current}
          organisations={[IRE, OKAFOR]}
          waiting={waiting}
          onSwitch={() => {}}
          onCreate={() => {}}
        />
        <button type="button">Keep editing</button>
      </MemoryRouter>
    );
    const { rerender } = render(switcher(IRE));

    fireEvent.click(switcherButton());
    fireEvent.click(screen.getByRole('option', { name: /Okafor Family/ }));
    const keep = screen.getByRole('button', { name: 'Keep editing' });
    keep.focus();
    rerender(switcher(OKAFOR));

    expect(document.activeElement).toBe(keep);
  });
});

describe('where focus goes on an offer in the switcher (sc-11369)', () => {
  function offering(invitations: unknown[] = []) {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const path = new URL(String(input)).pathname;

      if (path === '/api/join-offers') {
        return json(
          {
            domain: 'ire.events',
            offers: [{ id: 'org_3', name: 'Ìrè Events Kitchen' }],
            request: null,
          },
          200,
        );
      }

      if (path === '/api/join-offers/org_3/ask') {
        return json(
          {
            request: {
              organisation: { id: 'org_3', name: 'Ìrè Events Kitchen' },
              askedAt: '2026-10-19T10:00:00+00:00',
            },
          },
          201,
        );
      }

      if (path === '/api/join-offers/org_3/dismiss') return new Response(null, { status: 204 });

      return json({ invitations }, 200);
    });
  }

  it('takes Ask to join to the waiting line, read once', async () => {
    offering();
    inTwo();
    at('/app');

    fireEvent.click(await screen.findByRole('button', { name: /Switch organisation/ }));
    await openOffer();
    fireEvent.click(await screen.findByRole('button', { name: 'Ask to join Ìrè Events Kitchen' }));

    const line = await screen.findByText('we’ll email folake@ire.events when they answer.', {
      exact: false,
    });
    const asked = line.closest('.sw-asked');
    await waitFor(() => expect(document.activeElement).toBe(asked));
    expect(asked?.getAttribute('role')).toBeNull();
  });

  it('takes Not now to Create an organisation when no invitation is waiting', async () => {
    offering();
    inTwo();
    at('/app');

    fireEvent.click(await screen.findByRole('button', { name: /Switch organisation/ }));
    await openOffer();
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));

    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Create an organisation' }),
      ),
    );
  });

  it('takes Not now to the invitation’s tile when one is waiting', async () => {
    offering([
      {
        id: 'inv_1',
        organisation: { id: 'org_7', name: 'Adunni Weddings' },
        email: 'folake@ire.events',
        role: { id: 'role_3', seededAs: 'administrator', name: null },
        invitedBy: { name: 'Bisi Adeyemi' },
        expiresAt: '2026-10-23T09:00:00+00:00',
        refusal: null,
        forYou: true,
        signedInAs: 'folake@ire.events',
      },
    ]);
    inTwo();
    at('/app');

    fireEvent.click(await screen.findByRole('button', { name: /Switch organisation/ }));
    await screen.findByRole('button', { name: /^Adunni Weddings, Invitation · / });
    await openOffer();
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));

    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: /^Adunni Weddings, Invitation · / }),
      ),
    );
  });
});

describe('an invitation in the switcher, answered in its panel (sc-30412)', () => {
  const INVITATION = {
    id: 'inv_1',
    organisation: { id: 'org_7', name: 'Adunni Weddings' },
    email: 'folake@ire.events',
    role: { id: 'role_3', seededAs: 'administrator', name: null },
    invitedBy: { name: 'Bisi Adeyemi' },
    expiresAt: '2026-10-23T09:00:00+00:00',
    refusal: null,
    forYou: true,
    signedInAs: 'folake@ire.events',
  };
  const ADUNNI = membership({
    id: 'org_7',
    name: 'Adunni Weddings',
    role: { id: 'role_3', seededAs: 'administrator', name: null },
  });

  function answering(reply: (path: string) => Response | null) {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const path = new URL(String(input)).pathname;

      return reply(path) ?? json({ invitations: [INVITATION] }, 200);
    });
  }

  async function openInvitation(): Promise<HTMLElement> {
    fireEvent.click(await screen.findByRole('button', { name: /Switch organisation/ }));
    const tile = await screen.findByRole('button', { name: /^Adunni Weddings, Invitation · / });
    fireEvent.click(tile);

    return screen.getByRole('group', { name: 'Adunni Weddings' });
  }

  it('waits behind a dashed tile, then opens to who sent it and until when', async () => {
    answering(() => null);
    inTwo();
    at('/app');

    const panel = await openInvitation();

    expect(within(panel).getByText(/^Invitation from Bisi Adeyemi · /)).toBeDefined();
    expect(within(panel).getByText(/^Works until /)).toBeDefined();
    expect(
      within(panel).getByText('Declining tells Bisi Adeyemi you said no. Nothing else changes.'),
    ).toBeDefined();
  });

  it('accepts in place, says so on the place it made, and opens it', async () => {
    answering((path) =>
      path === '/api/invitations/inv_1/accept' ? json({ organisation: ADUNNI }, 200) : null,
    );
    inTwo();
    at('/app');

    const panel = await openInvitation();
    fireEvent.click(within(panel).getByRole('button', { name: 'Accept and join Adunni Weddings' }));

    const joined = await screen.findByText(/^You joined Adunni Weddings as /);
    await waitFor(() => expect(document.activeElement).toBe(joined.closest('[data-lands]')));
    expect(screen.queryByRole('button', { name: /^Adunni Weddings, Invitation/ })).toBeNull();
    expect(screen.getByRole('option', { name: /^Adunni Weddings, Your role/ })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Open Adunni Weddings' }));

    expect(await screen.findByText('Now working in Adunni Weddings.')).toBeDefined();
  });

  it('declines in place, and keeps the tile saying so', async () => {
    answering((path) =>
      path === '/api/invitations/inv_1/decline' ? new Response(null, { status: 204 }) : null,
    );
    inTwo();
    at('/app');

    const panel = await openInvitation();
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Decline the invitation to Adunni Weddings' }),
    );

    expect(
      await screen.findByText('You declined. Bisi Adeyemi will see that you said no.'),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: /^Adunni Weddings, Invitation/ })).toBeDefined();
  });

  it('keeps an answered tile only in the menu it was answered in', async () => {
    answering((path) =>
      path === '/api/invitations/inv_1/decline' ? new Response(null, { status: 204 }) : null,
    );
    inTwo();
    at('/app');

    const panel = await openInvitation();
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Decline the invitation to Adunni Weddings' }),
    );
    await screen.findByText('You declined. Bisi Adeyemi will see that you said no.');

    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: /Switch organisation/ }));

    expect(await screen.findByRole('option', { name: /Current/ })).toBeDefined();
    expect(screen.queryByRole('button', { name: /^Adunni Weddings, Invitation/ })).toBeNull();
  });

  it('keeps a tile whose answer did not reach us in the next menu', async () => {
    answering((path) => (path === '/api/invitations/inv_1/accept' ? json({}, 500) : null));
    inTwo();
    at('/app');

    const panel = await openInvitation();
    fireEvent.click(within(panel).getByRole('button', { name: 'Accept and join Adunni Weddings' }));
    await screen.findByText('Your answer did not reach us. Check your connection and try again.');

    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: /Switch organisation/ }));

    expect(
      await screen.findByRole('button', { name: /^Adunni Weddings, Invitation · / }),
    ).toBeDefined();
  });

  it('refuses a join when every team seat is in use, and keeps Accept on offer (sc-3930)', async () => {
    answering((path) =>
      path === '/api/invitations/inv_1/accept'
        ? new Response(
            JSON.stringify({
              type: 'https://soirely.com/errors/plan_limit_reached',
              title: 'Full.',
              status: 403,
              limit: 'team_seats',
              plan: 'free',
              used: 3,
              allowed: 3,
              organisation: 'Adunni Weddings',
            }),
            { status: 403, headers: { 'Content-Type': 'application/problem+json' } },
          )
        : null,
    );
    inTwo();
    at('/app');

    const panel = await openInvitation();
    fireEvent.click(within(panel).getByRole('button', { name: 'Accept and join Adunni Weddings' }));

    const refused = await screen.findByRole('dialog', {
      name: 'Every team seat at Adunni Weddings is in use',
    });
    expect(within(refused).getByText('Your invitation stays open. Nothing is lost.')).toBeDefined();
    fireEvent.click(within(refused).getByRole('button', { name: 'Not now' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(
      within(panel).getByRole('button', { name: 'Accept and join Adunni Weddings' }),
    ).toBeDefined();
  });

  it('reads a managed refusal in the panel, and keeps it in the next menu (sc-563)', async () => {
    const message =
      'Your ire.events address is managed by Ìrè Events, so you can only be a member there.';
    answering((path) =>
      path === '/api/invitations/inv_1/accept'
        ? new Response(
            JSON.stringify({
              type: 'https://soirely.com/errors/domain_managed',
              title: 'Managed.',
              status: 409,
              detail: message,
              organisation: 'Ìrè Events',
            }),
            { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
          )
        : null,
    );
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
    inTwo();
    at('/app');

    const panel = await openInvitation();
    fireEvent.click(within(panel).getByRole('button', { name: 'Accept and join Adunni Weddings' }));

    const title = await within(panel).findByRole('heading', { name: 'Managed by Ìrè Events' });
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(scrolled).toHaveBeenCalledWith(expect.objectContaining({ block: 'nearest' }));
    expect(within(panel).queryByRole('alert')).toBeNull();
    expect(within(panel).getByText(message)).toBeDefined();
    expect(within(panel).getByText('Access to a single event still works.')).toBeDefined();
    expect(
      within(panel).getByRole('link', { name: 'Change your main email address' }),
    ).toBeDefined();
    expect(within(panel).queryByRole('button', { name: /^Accept and join/ })).toBeNull();

    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: /Switch organisation/ }));

    expect(
      await screen.findByRole('button', { name: /^Adunni Weddings, Invitation · / }),
    ).toBeDefined();
  });

  it('never counts one the API lists as managed, and opens it on the banner with no answers (sc-73668)', async () => {
    const message =
      'Your ire.events address is managed by Ìrè Events, so you can only be a member there.';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      new URL(String(input)).pathname === '/api/invitations'
        ? json(
            {
              invitations: [
                {
                  ...INVITATION,
                  managed: {
                    domain: 'ire.events',
                    organisation: { id: 'org_1', name: 'Ìrè Events' },
                    message,
                  },
                },
              ],
            },
            200,
          )
        : json({}, 404),
    );
    inTwo();
    at('/app');

    const button = await screen.findByRole('button', { name: /Switch organisation/ });
    await waitFor(() => expect(fetch).toHaveBeenCalled());

    expect(button.textContent).not.toMatch(/invitation/);
    expect(button.getAttribute('aria-label') ?? button.textContent).not.toMatch(/invitation/);

    const panel = await openInvitation();

    expect(
      await within(panel).findByRole('heading', { name: 'Managed by Ìrè Events' }),
    ).toBeDefined();
    expect(within(panel).getByText(message)).toBeDefined();
    expect(within(panel).queryByRole('button', { name: /^Accept and join/ })).toBeNull();
    expect(within(panel).queryByRole('button', { name: /^Decline/ })).toBeNull();
  });

  it('says when the answer did not reach us, and keeps both answers', async () => {
    answering((path) => (path === '/api/invitations/inv_1/accept' ? json({}, 500) : null));
    inTwo();
    at('/app');

    const panel = await openInvitation();
    fireEvent.click(within(panel).getByRole('button', { name: 'Accept and join Adunni Weddings' }));

    expect(
      await screen.findByText('Your answer did not reach us. Check your connection and try again.'),
    ).toBeDefined();
    expect(
      within(panel).getByRole('button', { name: 'Decline the invitation to Adunni Weddings' }),
    ).toBeDefined();
  });

  it('says Joining… on the pressed answer while it is sent, and holds the other dimmed', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const path = new URL(String(input)).pathname;

      return path === '/api/invitations/inv_1/accept'
        ? new Promise<Response>(() => {})
        : Promise.resolve(json({ invitations: [INVITATION] }, 200));
    });
    inTwo();
    at('/app');

    const panel = await openInvitation();
    const accept = within(panel).getByRole('button', { name: 'Accept and join Adunni Weddings' });
    fireEvent.click(accept);

    await waitFor(() => expect(accept.textContent).toBe('Joining…'));
    expect(accept.getAttribute('aria-busy')).toBe('true');
    expect(accept.hasAttribute('data-off')).toBe(false);

    const decline = within(panel).getByRole('button', {
      name: 'Decline the invitation to Adunni Weddings',
    });
    expect(decline.textContent).toBe('Decline');
    expect(decline.getAttribute('aria-disabled')).toBe('true');
    expect(decline.hasAttribute('data-off')).toBe(true);
  });

  it('leaves the role out of the tile and the panel once it is gone, with no dangling dot', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      json({ invitations: [{ ...INVITATION, role: null }] }, 200),
    );
    inTwo();
    at('/app');

    fireEvent.click(await screen.findByRole('button', { name: /Switch organisation/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Adunni Weddings, Invitation' }));
    const panel = screen.getByRole('group', { name: 'Adunni Weddings' });

    expect(within(panel).getByText('Invitation from Bisi Adeyemi')).toBeDefined();
  });
});

describe('more than 15 organisations (sc-30412)', () => {
  const MANY = Array.from({ length: 16 }, (_, index) =>
    membership({ id: `org_${index + 1}`, name: index === 0 ? 'Ìrè Events' : `Place ${index + 1}` }),
  );

  function inMany(): void {
    __setSessionState({
      status: 'signedIn',
      session: {
        name: 'Folake Adeyemi',
        email: 'folake@ire.events',
        verified: true,
        complete: true,
        awaiting: null,
        providers: [],
        userId: 'u1',
        needsOrganisation: false,
        hasPassword: true,
        organisation: MANY[0] ?? IRE,
        organisations: MANY,
        organisationCountry: null,
        timezone: null,
        waitingFor: null,
      },
    });
  }

  it('heads the menu with a search only past 15, narrowing by name', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ invitations: [] }, 200));
    inMany();
    at('/app');

    fireEvent.click(screen.getByRole('button', { name: /Switch organisation/ }));
    const search = screen.getByRole('searchbox', { name: 'Search organisations' });
    fireEvent.change(search, { target: { value: 'ire' } });

    expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(1);

    fireEvent.change(search, { target: { value: 'Belém' } });

    expect(screen.getByText('No organisation matches “Belém”.')).toBeDefined();
  });

  it('has no search at 15 or fewer', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ invitations: [] }, 200));
    inTwo();
    at('/app');

    fireEvent.click(screen.getByRole('button', { name: /Switch organisation/ }));

    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Where are you working?' })).toBeDefined();
  });
});

describe('events from outside in the switcher (sc-68438)', () => {
  it('lists them under the organisations, under way first, and opens the one chosen', () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-28T12:00:00Z'));
    const opened = vi.fn();
    const waiting = {
      invitations: [],
      outcomes: {},
      firstJoined: null,
      answer: vi.fn(),
    } as unknown as WaitingInvitations;
    const gala = {
      id: 'ev_gala',
      name: 'Gala',
      organisationName: 'Les Salons',
      role: 'can_view' as const,
      jobLabel: null,
      startsAt: '2099-11-21T19:30:00+01:00',
      endsAt: '2099-11-22T01:00:00+01:00',
      timeZone: 'Europe/Lisbon',
    };
    const congress = {
      ...gala,
      id: 'ev_congress',
      name: 'Congress',
      organisationName: 'Congressos',
      startsAt: '2020-11-07T08:30:00+00:00',
      endsAt: '2099-11-07T19:00:00+00:00',
      timeZone: 'Europe/Lisbon',
    };
    render(
      <MemoryRouter>
        <OrganisationSwitcher
          current={IRE}
          organisations={[IRE]}
          waiting={waiting}
          outside={[gala, congress]}
          onSwitch={() => {}}
          onOutside={opened}
          onCreate={() => {}}
        />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /^Organisation: Ìrè Events/u }));
    const group = screen.getByRole('region', { name: 'Events from outside' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((row) => row.getAttribute('aria-label')),
    ).toEqual([
      'Congress. Congressos · Sat, Nov 7 · 08:30. Under way',
      'Gala. Les Salons · Sat, Nov 21 · 19:30',
    ]);
    expect(within(group).queryByText('You’re here')).toBeNull();

    fireEvent.click(within(group).getByRole('button', { name: /^Gala\./u }));
    expect(opened).toHaveBeenCalledWith('ev_gala');
  });
});
