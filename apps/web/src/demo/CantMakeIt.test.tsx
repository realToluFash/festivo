import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);

  return router;
}

const door1 = 'Door, Saturday 16:30 to 21:00';
const door2 = 'Door, Saturday 23:00 to Sunday 02:00';

describe('Can’t make it from the staff link (sc-112434)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
  afterEach(cleanup);

  it('lists the shifts on the closed page, soonest first, and asks once', SLOW, async () => {
    open('/demo/staff-link/cant-make-it?state=closed');

    await screen.findByText('This link works from 04:30 on Saturday, Nov 7.', undefined, WAIT);
    expect(screen.getAllByText(/^Saturday/u).map((one) => one.textContent)).toEqual([
      'Saturday 16:30 to 21:00',
      'Saturday 23:00 to Sunday 02:00',
    ]);

    fireEvent.click(screen.getByRole('button', { name: `Can’t make it: ${door1}` }));
    const dialog = screen.getByRole('alertdialog', {
      name: 'Tell Lumen Feiras you can’t make your Door shift, Saturday 16:30 to 21:00?',
    });
    expect(dialog).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Keep my shift' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByText('Lumen Feiras has been told you can’t make it.')).toBeNull();
  });

  it('marks and unmarks each shift on its own', SLOW, async () => {
    open('/demo/staff-link/cant-make-it?state=closed');
    await screen.findByText('Your shifts', undefined, WAIT);

    fireEvent.click(screen.getByRole('button', { name: `Can’t make it: ${door2}` }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Can’t make it' }).at(-1)!);

    expect(screen.getAllByText('Lumen Feiras has been told you can’t make it.')).toHaveLength(2);
    expect(screen.getByRole('button', { name: `I can make it after all: ${door2}` })).toBe(
      document.activeElement,
    );
    expect(screen.getByRole('button', { name: `Can’t make it: ${door1}` })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: `I can make it after all: ${door2}` }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('button', { name: `Can’t make it: ${door2}` })).toBe(
      document.activeElement,
    );
  });

  it(
    'signs a signed-out person in first, and comes back to the same shift’s question',
    SLOW,
    async () => {
      const router = open('/demo/staff-link/cant-make-it?state=closedSignedOut');
      await screen.findByText('Your shifts', undefined, WAIT);

      fireEvent.click(screen.getByRole('button', { name: `Can’t make it: ${door2}` }));
      await screen.findByRole('button', { name: 'Send code' }, WAIT);
      expect(router.state.location.search).toContain(
        encodeURIComponent('/demo/staff-link/cant-make-it?state=question&shift=door2'),
      );
    },
  );

  it('opens the same shift’s question when it lands back', SLOW, async () => {
    open('/demo/staff-link/cant-make-it?state=question&shift=door2');

    await screen.findByRole(
      'alertdialog',
      { name: 'Tell Lumen Feiras you can’t make your Door shift, Saturday 23:00 to Sunday 02:00?' },
      WAIT,
    );
  });

  it(
    'puts the button under Your shift once the link is open, and under the Later line',
    SLOW,
    async () => {
      open('/demo/staff-link/cant-make-it?state=openTwo');

      await screen.findByText('Your shift', undefined, WAIT);
      expect(
        screen.getByRole('button', { name: 'Can’t make it: Waiter, Saturday 17:00 to 23:00' }),
      ).toBeDefined();
      expect(
        screen.getByRole('button', {
          name: 'Can’t make it: Bartender, Saturday 23:00 to Sunday 01:00',
        }),
      ).toBeDefined();
    },
  );

  it(
    'gives each further shift its own Later line and its own button, marked on its own',
    SLOW,
    async () => {
      open('/demo/staff-link/cant-make-it?state=openThree');

      await screen.findByText('Your shift', undefined, WAIT);
      expect(screen.getByText('Waiter')).toBeDefined();
      expect(screen.getByText('17:00 to 21:00')).toBeDefined();
      expect(screen.getAllByText(/^Later:/u).map((one) => one.textContent)).toEqual([
        'Later: Bartender from 21:00',
        'Later: Door from 23:00',
      ]);
      expect(
        screen.getAllByRole('button', { name: /^Can’t make it: /u }).map((one) => one.ariaLabel),
      ).toEqual([
        'Can’t make it: Waiter, Saturday 17:00 to 21:00',
        'Can’t make it: Bartender, Saturday 21:00 to 23:00',
        'Can’t make it: Door, Saturday 23:00 to Sunday 01:00',
      ]);

      fireEvent.click(
        screen.getByRole('button', { name: 'Can’t make it: Door, Saturday 23:00 to Sunday 01:00' }),
      );
      fireEvent.click(screen.getAllByRole('button', { name: 'Can’t make it' }).at(-1)!);

      expect(document.querySelectorAll('.cm-told-line')).toHaveLength(1);
      expect(
        screen.getByRole('button', {
          name: 'I can make it after all: Door, Saturday 23:00 to Sunday 01:00',
        }),
      ).toBe(document.activeElement);
      expect(screen.getAllByRole('button', { name: /^Can’t make it: /u })).toHaveLength(2);
    },
  );

  it(
    'shows a marked shift signed out without the organiser’s name, and signs in before unmarking',
    SLOW,
    async () => {
      const router = open('/demo/staff-link/cant-make-it?state=closedSignedOutMarked');
      await screen.findByText('Your shifts', undefined, WAIT);

      expect(
        screen.getByText('The event’s organiser has been told you can’t make it.'),
      ).toBeDefined();
      expect(screen.queryByText(/Lumen Feiras/u)).toBeNull();
      expect(screen.getByRole('button', { name: `Can’t make it: ${door2}` })).toBeDefined();

      fireEvent.click(screen.getByRole('button', { name: `I can make it after all: ${door1}` }));
      await screen.findByRole('button', { name: 'Send code' }, WAIT);
      expect(router.state.location.search).toContain(
        encodeURIComponent('/demo/staff-link/cant-make-it?state=marked&at=door1'),
      );
    },
  );

  it('lands back on the marked shift, naming the organiser, still marked', SLOW, async () => {
    open('/demo/staff-link/cant-make-it?state=marked&at=door1');

    const after = await screen.findByRole(
      'button',
      { name: `I can make it after all: ${door1}` },
      WAIT,
    );
    expect(after).toBe(document.activeElement);
    expect(screen.getByText('Lumen Feiras has been told you can’t make it.')).toBeDefined();
  });

  it('refuses a press after the start, and the reloaded page offers nothing', SLOW, async () => {
    open('/demo/staff-link/cant-make-it?state=startedPress');
    await screen.findByText('Your shift', undefined, WAIT);
    expect(screen.queryByText(/^Clock in opens at/u)).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^Can’t make it: Waiter/u }));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('alert').textContent).toBe(
      'This shift has already started, so nothing was changed.',
    );
    expect(screen.queryByRole('button', { name: /^Can’t make it/u })).toBeNull();
    expect(screen.queryByText(/^Clock in opens at/u)).toBeNull();
  });

  it('refuses a press once the event is over, and keeps the mark as it was', SLOW, async () => {
    open('/demo/staff-link/cant-make-it?state=overPress');
    await screen.findByText('Your shift', undefined, WAIT);

    fireEvent.click(screen.getByRole('button', { name: /^I can make it after all/u }));

    expect(screen.getByRole('alert').textContent).toBe(
      'This event is already over, so nothing was changed.',
    );
    expect(screen.getByText('Lumen Feiras has been told you can’t make it.')).toBeDefined();
    expect(screen.queryByRole('button', { name: /^I can make it after all/u })).toBeNull();
  });
});

describe('the organiser’s side of Can’t make it (sc-112434)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
  afterEach(cleanup);

  it('reads the chip once with its word, and Coverage goes short and back', SLOW, async () => {
    open('/demo/events/evt-wed-4/staff/jobs?state=cantMakeIt');

    await screen.findByText('Tolu Bello, Can’t make it', undefined, WAIT);
    expect(screen.getAllByText('Tolu Bello, Can’t make it')).toHaveLength(1);
    expect(screen.getByText(/Short 1 · 16:30 to 21:00/u)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Demo: Tolu Bello can make it after all' }));
    expect(screen.queryByText('Tolu Bello, Can’t make it')).toBeNull();
    expect(screen.queryByText(/Short 1 · 16:30 to 21:00/u)).toBeNull();
  });

  it('carries one Roster line per marked shift', SLOW, async () => {
    open('/demo/events/evt-wed-4/staff/roster?state=cantMakeItTwo');

    await screen.findByText(
      'Can’t make their Door shift, Saturday 16:30 to 21:00.',
      undefined,
      WAIT,
    );
    expect(
      screen.getByText('Can’t make their Door shift, Saturday 23:00 to Sunday 02:00.'),
    ).toBeDefined();
  });
});
