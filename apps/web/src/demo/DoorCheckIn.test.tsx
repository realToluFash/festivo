import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const ADAEZE = 'Chief Mrs Adaeze Okonkwo-Williams';

async function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1 }, WAIT);

  return router;
}

function status(): string {
  return screen
    .getAllByRole('status')
    .map((one) => one.textContent)
    .join(' | ');
}

describe('door staff check guests in from a browser (sc-28230)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
  afterEach(cleanup);

  it('goes back to Your shift by an address, with no tab bar', SLOW, async () => {
    await open('/demo/check-in?state=list');

    expect(screen.getByRole('link', { name: 'Your shift' }).getAttribute('href')).toBe(
      '/demo/check-in/shift',
    );
    expect(screen.queryByRole('navigation')).toBeNull();
    cleanup();

    await open('/demo/check-in?state=list&holder=code');
    expect(screen.getByRole('link', { name: 'Joana & Rui’s wedding' }).getAttribute('href')).toBe(
      '/demo/redeem?state=from-check-in',
    );
    expect(screen.getByText('Joana & Rui’s wedding · Bar and drinks')).toBeDefined();
  });

  it('marks an arrival, says so as a status, and undoes it', SLOW, async () => {
    await open('/demo/check-in?state=searching');

    fireEvent.click(screen.getByRole('button', { name: `Arrived: ${ADAEZE}` }));

    expect(status()).toContain(`${ADAEZE} arrived at 19:42.`);
    expect(screen.getByText('Arrived at 19:42 · Bisi Adeyemi')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: `Undo arrival: ${ADAEZE}` }));

    expect(await screen.findByText('Arrival undone')).toBeDefined();
    expect(screen.getByRole('button', { name: `Arrived: ${ADAEZE}` })).toBeDefined();
  });

  it('shows the row’s buttons in French, after the name in the page', SLOW, async () => {
    await open('/demo/check-in?state=arrived&lang=fr');

    const undo = screen.getByRole('button', { name: `Annuler l’arrivée, ${ADAEZE}` });
    const name = screen.getByText(ADAEZE);

    expect(undo.textContent).toBe('Annuler l’arrivée');
    expect(name.compareDocumentPosition(undo)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('offers a walk-in when nobody matches, and checks the name first', SLOW, async () => {
    await open('/demo/check-in?state=no_match');

    fireEvent.click(screen.getByRole('button', { name: 'Add walk-in' }));
    const sheet = screen.getByRole('dialog', { name: 'Add walk-in' });
    const field = within(sheet).getByLabelText('Full name');

    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: '  ' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Add and mark arrived' }));
    expect(within(sheet).getByRole('alert').textContent).toBe('Enter their full name.');

    fireEvent.change(field, { target: { value: 'Kunle Adeyemi' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Add and mark arrived' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(status()).toContain('Kunle Adeyemi added as a walk-in. Arrived at 19:42.');
    expect(screen.getByText('Walk-in')).toBeDefined();
  });

  it('offers to mark a name already on the list arrived', SLOW, async () => {
    await open('/demo/check-in?state=walk_in_duplicate');
    const sheet = screen.getByRole('dialog', { name: 'Add walk-in' });

    expect(within(sheet).getByText('Folasade Bello is already on the list')).toBeDefined();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Mark them arrived' }));

    expect(status()).toContain('Folasade Bello arrived at 19:42.');
  });

  it('records nothing while offline, and nothing is queued', SLOW, async () => {
    await open('/demo/check-in?state=offline');

    expect(
      screen.getByText('Offline · as of 19:45', { selector: '.offline-band-words span' }),
    ).toBeDefined();
    expect(screen.getAllByText('Not recorded. Try again.').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Arrived: Ngozi Eze' }));
    expect(screen.queryByText('Arrived at 19:42 · Bisi Adeyemi')).toBeNull();

    fireEvent.click(screen.getByRole('switch', { name: 'Demo: the connection is back' }));
    expect(screen.queryByText('Offline · as of 19:45')).toBeNull();
    expect(screen.getByText('Arrived at 19:46 · Samuel Okafor')).toBeDefined();
  });

  it(
    'says it is offline in French, with the words before Try again (sc-222104)',
    SLOW,
    async () => {
      await open('/demo/check-in?state=offline&lang=fr');

      const said = screen.getByText(/19:45/, { selector: '.offline-band-words span' });
      const retry = screen.getByRole('button', { name: 'Réessayer' });

      expect(said.textContent).toContain('Hors ligne');
      expect(said.compareDocumentPosition(retry)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      fireEvent.click(retry);
      expect(said.textContent).toContain('19:45');
    },
  );

  it('clears the search once, and the next name goes in the field (sc-222106)', SLOW, async () => {
    await open('/demo/check-in?state=companions');
    const search = screen.getByLabelText('Search by name');

    fireEvent.change(search, { target: { value: 'Nobody Here' } });
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));

    expect((search as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(search);
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
    expect(screen.getAllByText(/^Guest of /).length).toBeGreaterThan(0);
  });

  it('adds no walk-in while offline, and the sheet says so', SLOW, async () => {
    await open('/demo/check-in?state=offline');

    fireEvent.change(screen.getByLabelText('Search by name'), { target: { value: 'Kunle' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add walk-in' }));
    const sheet = screen.getByRole('dialog', { name: 'Add walk-in' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Add and mark arrived' }));

    expect(within(sheet).getByRole('alert').textContent).toBe('Not recorded. Try again.');
    expect(screen.queryByText('Walk-in')).toBeNull();
    expect(status()).not.toContain('added as a walk-in');
  });

  it(
    'keeps Tab inside the walk-in sheet, and a live arrival leaves focus where it is',
    SLOW,
    async () => {
      await open('/demo/check-in?state=live');

      fireEvent.change(screen.getByLabelText('Search by name'), { target: { value: 'Kunle' } });
      fireEvent.click(screen.getByRole('button', { name: 'Add walk-in' }));
      const sheet = screen.getByRole('dialog', { name: 'Add walk-in' });
      const cancel = within(sheet).getByRole('button', { name: 'Cancel' });

      cancel.focus();
      fireEvent.keyDown(document, { key: 'Tab' });
      expect(document.activeElement).toBe(within(sheet).getByLabelText('Full name'));

      cancel.focus();
      const before = screen.getByText(/^\d+ of \d+ arrived$/).textContent;
      await waitFor(
        () => expect(screen.getByText(/^\d+ of \d+ arrived$/).textContent).not.toBe(before),
        WAIT,
      );
      expect(document.activeElement).toBe(cancel);
    },
  );

  it(
    'lands another device’s arrival without announcing it or touching the search',
    SLOW,
    async () => {
      await open('/demo/check-in?state=live');
      const search = screen.getByLabelText('Search by name');

      fireEvent.change(search, { target: { value: 'ngozi' } });
      await waitFor(
        () => expect(screen.getByText('Arrived at 19:44 · Samuel Okafor')).toBeDefined(),
        WAIT,
      );

      expect((search as HTMLInputElement).value).toBe('ngozi');
      expect(status()).not.toContain('Ngozi');
    },
  );

  it('reads only before check-in opens, and has no ended state in the browser', SLOW, async () => {
    await open('/demo/check-in?state=before_open');
    expect(screen.getByText('Check-in opens at 16:00')).toBeDefined();
    expect(screen.queryByRole('button', { name: /^Arrived/ })).toBeNull();
    cleanup();

    await open('/demo/check-in?state=empty_closed');
    expect(screen.getByRole('heading', { name: 'Nobody is on the list yet' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Add walk-in' })).toBeNull();
    cleanup();

    await open('/demo/check-in?state=ended');
    expect(screen.queryByText('This event has ended.')).toBeNull();
  });

  it(
    'shows the erased as Erased guest with their arrivals, and clears a search back to them (sc-212911)',
    SLOW,
    async () => {
      await open('/demo/check-in?state=mixed_erased');

      expect(screen.getAllByText('Erased guest')).toHaveLength(3);
      expect(screen.getByText('Walk-in')).toBeDefined();
      expect(screen.getByText('Arrived at 19:38 · Samuel Okafor')).toBeDefined();
      expect(screen.getByText('4 of 7 arrived')).toBeDefined();
      expect(screen.queryByRole('button', { name: /Erased guest/ })).toBeNull();
      expect(screen.getByRole('button', { name: 'Undo arrival: Tunde Bakare' })).toBeDefined();

      fireEvent.change(screen.getByLabelText('Search by name'), { target: { value: 'Adewale' } });
      expect(screen.getByText('Nobody on the list matches “Adewale”.')).toBeDefined();
      fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
      expect(screen.getAllByText('Erased guest')).toHaveLength(3);
      cleanup();

      await open('/demo/check-in?state=all_erased');
      expect(screen.getAllByText('Erased guest')).toHaveLength(15);
      expect(screen.getByText('Arrived at 19:38')).toBeDefined();
      expect(screen.getByText('4 of 7 arrived')).toBeDefined();
      expect(screen.queryByRole('button', { name: /arriv/i })).toBeNull();
    },
  );

  it('names nothing when not signed in, and offers a door code', SLOW, async () => {
    await open('/demo/check-in?state=not_signed_in');

    expect(screen.getByRole('heading', { name: 'Sign in from your link or code' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Enter a door code' })).toBeDefined();
    expect(screen.queryByText(/Joana|Adaeze|Bisi/)).toBeNull();
    expect(screen.queryByText('Signed out.')).toBeNull();
  });

  it(
    'signs out of the shift page check-in leads to without leaving it, and a reload drops the line',
    SLOW,
    async () => {
      const router = await open('/demo/check-in/shift');
      fireEvent.click(screen.getAllByRole('button', { name: 'Sign out' })[0]!);

      const title = await screen.findByRole('heading', { name: 'Sign in from your link or code' });
      expect(screen.getByRole('status').textContent).toBe('Signed out.');
      expect(document.activeElement).toBe(title);
      expect(router.state.location.pathname).toBe('/demo/check-in/shift');
      expect(screen.getByRole('link', { name: 'Enter a door code' })).toBeDefined();
      expect(screen.queryByText(/Bisi|Door/)).toBeNull();
      cleanup();

      await open(`${router.state.location.pathname}${router.state.location.search}`);
      expect(screen.getByRole('heading', { name: 'Sign in from your link or code' })).toBeDefined();
      expect(screen.queryByText('Signed out.')).toBeNull();
    },
  );

  it(
    'replaces the list once access ends, and Can view goes back to the shift page',
    SLOW,
    async () => {
      await open('/demo/check-in?state=outside_window');
      expect(
        screen.getByText('This link is yours alone. Nothing stays on this device.'),
      ).toBeDefined();
      expect(screen.queryByText(ADAEZE)).toBeNull();
      cleanup();

      await open('/demo/check-in?state=level_view');
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Tonight you’re on Door' }),
      ).toBeDefined();
      expect(screen.queryByRole('link', { name: 'Check-in' })).toBeNull();
    },
  );

  it('opens from the shift page and from You’re in at Can check guests in only', SLOW, async () => {
    await open('/demo/check-in/shift');
    const checkIn = screen.getByRole('link', { name: 'Check-in' });
    const clock = screen.getByRole('button', { name: /Clock out/ });
    const yourShift = screen.getByRole('heading', { name: 'Your shift' });
    expect(clock.compareDocumentPosition(checkIn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      checkIn.compareDocumentPosition(yourShift) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    cleanup();

    await open('/demo/check-in/shift?level=view');
    expect(screen.getByRole('heading', { level: 1, name: 'Tonight you’re on Door' })).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Check-in' })).toBeNull();
    cleanup();

    await open('/demo/redeem?state=browser-in');
    expect(screen.getByRole('link', { name: 'Check-in' }).getAttribute('href')).toBe(
      '/demo/check-in?state=list&holder=code',
    );
    expect(screen.getByRole('button', { name: 'Open the event' })).toBeDefined();
    cleanup();

    await open('/demo/redeem?state=browser-in-view');
    expect(screen.queryByRole('link', { name: 'Check-in' })).toBeNull();
  });
});
