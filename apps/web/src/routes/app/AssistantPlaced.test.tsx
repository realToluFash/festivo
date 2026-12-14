import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { NAV_AREAS } from '../../components/eventSideAreas.ts';
import { PHONE_WIDTH } from '../../phoneWidth.ts';
import { __setSessionState } from '../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../test-memberships.ts';
import { routes } from '../index.tsx';
import { eventAreaPath } from './events/EventNav.tsx';

const EVENT = {
  id: 'ev_1',
  organisationId: 'org_1',
  name: 'Adaeze & Tunde',
  type: 'wedding',
  status: 'live',
  phase: 'live',
  startsAt: '2099-11-14T16:00:00+01:00',
  endsAt: '2099-11-15T02:00:00+01:00',
  timeZone: 'Africa/Lagos',
  dayCount: 1,
  currency: 'NGN',
  cover: null,
  venue: null,
  arrivalNote: null,
  hosts: [],
  madeLiveAt: null,
  pausedAt: null,
  concludedAt: null,
  createdAt: '2026-10-21T09:00:00+00:00',
  permissions: [...OWNER_PERMISSIONS, 'service.work', 'service.manage'],
  milestones: [],
};

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json', ETag: '"1"' },
  });
}

/** The event and the organisation's assistant switch; every other request waits, so each area stays as it first draws. */
function serving(): void {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const path = new URL(String(input)).pathname;

    if (path === '/api/events/ev_1') return json({ event: EVENT });
    if (path === '/api/orgs/org_1/assistant') return json({ on: true, ownerChanges: true });

    return new Promise<Response>(() => {});
  });
}

let phone = false;

beforeEach(() => {
  phone = false;
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        get matches() {
          return query === PHONE_WIDTH ? phone : false;
        },
        media: query,
        addEventListener() {},
        removeEventListener() {},
      }) as never,
  );
  const organisation = membership({ id: 'org_1' });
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
      organisation,
      organisations: [organisation],
      organisationCountry: null,
      timezone: null,
      waitingFor: null,
    },
  });
  serving();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

function at(path: string): void {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
}

const panel = () => screen.queryByRole('complementary', { name: 'Assistant' });

describe('the assistant in the app’s shell (sc-3982)', () => {
  it.each(NAV_AREAS)('opens from %s’s header and closes with Esc', async (area) => {
    at(eventAreaPath('ev_1', area));

    const button = await screen.findByRole('button', { name: 'Assistant' });
    expect(button.closest('main')).not.toBeNull();
    expect(panel()).toBeNull();

    fireEvent.click(button);
    expect(panel()).not.toBeNull();

    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Ask about this event' }), {
      key: 'Escape',
    });
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Assistant' }));
  });

  it('opens from the band above an area in a phone’s window', async () => {
    phone = true;
    sessionStorage.setItem('soirely.showPageAnyway', '1');
    at(eventAreaPath('ev_1', 'guests'));

    const button = await screen.findByRole('button', { name: 'Assistant' });
    expect(button.closest('header.shell-band')).not.toBeNull();

    fireEvent.click(button);
    expect(panel()).not.toBeNull();
  });

  it('shows no button and no panel while the area is handed to the app', async () => {
    phone = true;
    at(eventAreaPath('ev_1', 'guests'));

    await screen.findByText(/Adaeze & Tunde/u);
    await act(async () => {});
    expect(panel()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Assistant' })).toBeNull();
  });

  it('shows no button outside an event', async () => {
    at('/app/events');

    await waitFor(() => expect(document.querySelector('main')).not.toBeNull());
    await act(async () => {});
    expect(screen.queryByRole('button', { name: 'Assistant' })).toBeNull();
  });
});

describe('Menu with its icon alone in a phone’s bar (sc-169519)', () => {
  it('keeps its name, opens its sheet and takes focus back, the switcher without its mark still opening the list', async () => {
    const resized: (() => void)[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
    phone = true;
    sessionStorage.setItem('soirely.showPageAnyway', '1');
    at(eventAreaPath('ev_1', 'overview'));

    await screen.findByRole('button', { name: 'Assistant' });
    // The band grows as Assistant arrives; jsdom lays nothing out, so the name has no room and the bar takes all three steps.
    act(() => resized.at(-1)?.());
    expect(document.querySelector('.shell-band.is-tight')).not.toBeNull();
    expect(document.querySelector('.shell-sidebar.is-menu-icon.is-markless')).not.toBeNull();

    const menu = screen.getByRole('button', { name: 'Menu' });
    expect(menu.getAttribute('aria-haspopup')).toBe('dialog');
    expect(menu.getAttribute('aria-expanded')).toBe('false');

    menu.focus();
    fireEvent.click(menu);
    const sheet = screen.getByRole('dialog', { name: 'Menu' });
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    expect(menu.getAttribute('aria-controls')).toBe(sheet.id);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull();
    expect(document.activeElement).toBe(menu);

    const switcher = document.querySelector<HTMLButtonElement>('.shell-sidebar .sw-opener')!;
    expect(switcher.getAttribute('aria-haspopup')).toBe('listbox');
    fireEvent.click(switcher);
    expect(switcher.getAttribute('aria-expanded')).toBe('true');
  });
});
