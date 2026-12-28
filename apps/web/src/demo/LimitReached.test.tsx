import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };

async function refused(state: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/limit-reached?state=${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1 }, FIRST_LOAD);
}

describe('the refusal at a limit, on the web (sc-3930)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
  afterEach(() => vi.useRealTimers());

  it('gives billing.manage Buy Solo, naming Solo, and no Ask an owner (sc-181860)', async () => {
    await refused('liveManage');
    const dialog = screen.getByRole('dialog', { name: 'Your plan allows 2 live events at once' });

    expect(within(dialog).getByRole('button', { name: 'Buy Solo' })).toBeDefined();
    expect(within(dialog).queryByRole('button', { name: 'Ask an owner' })).toBeNull();
    expect(within(dialog).queryByRole('button', { name: 'Compare plans' })).toBeNull();
    expect(
      within(dialog).getByText(/Another event can go live when Summer gala ends/u),
    ).toBeDefined();
  });

  it('names Soirely support, the end and the plan’s own value while support has raised it (sc-169213)', async () => {
    await refused('liveRaised');
    const dialog = screen.getByRole('dialog', {
      name: 'Soirely support raised your limit to 4 live events at once',
    });

    expect(
      within(dialog).getByText(
        'The raised limit lasts until Friday 18 Dec at 23:59 GMT. After that, your Free plan allows 2.',
      ),
    ).toBeDefined();
    expect(
      within(dialog).getByText('4 of 4 live events · raised by Soirely support'),
    ).toBeDefined();
    expect(within(dialog).getByRole('button', { name: 'Change plan' })).toBeDefined();
  });

  it('writes a raised guest limit’s end as GMT, as the product does (sc-169213)', async () => {
    await refused('guestRaised');
    const dialog = screen.getByRole('dialog', {
      name: 'Soirely support raised your limit to 150 people per event',
    });

    expect(
      within(dialog).getByText(
        'The raised limit lasts until Friday 18 Dec at 23:59 GMT. After that, your Free plan allows 100.',
      ),
    ).toBeDefined();
  });

  it('leaves out the go-live line when the first to end outlasts the raise (sc-169213)', async () => {
    await refused('liveRaisedOutlasts');
    const dialog = screen.getByRole('dialog', {
      name: 'Soirely support raised your limit to 4 live events at once',
    });

    expect(within(dialog).queryByText(/Another event can go live/u)).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Change plan' })).toBeDefined();
  });

  it('leaves out the go-live line once the raise has ended over the plan (sc-169213)', async () => {
    await refused('liveRaiseEnded');
    const dialog = screen.getByRole('dialog', { name: 'Your plan allows 2 live events at once' });

    expect(within(dialog).getByText('4 of 2 live events · Free plan')).toBeDefined();
    expect(within(dialog).queryByText(/Another event can go live/u)).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Ask an owner' })).toBeDefined();
  });

  it('asks an owner: sending, then the sent line in the status region', async () => {
    await refused('liveOther');
    vi.useFakeTimers();
    const dialog = screen.getByRole('dialog', { name: 'Your plan allows 2 live events at once' });
    const ask = within(dialog).getByRole('button', { name: 'Ask an owner' });

    fireEvent.click(ask);
    expect(ask.getAttribute('aria-busy')).toBe('true');
    act(() => vi.runAllTimers());

    expect(within(dialog).queryByRole('button', { name: 'Ask an owner' })).toBeNull();
    expect(within(dialog).getByRole('status').textContent).toBe(
      'The owners have been sent the link to Compare plans.',
    );
  });

  it('keeps the button after Not sent, and the next press clears the line', async () => {
    await refused('liveNotSent');
    const dialog = screen.getByRole('dialog', { name: 'Your plan allows 2 live events at once' });

    expect(within(dialog).getByRole('alert').textContent).toBe('Not sent. Try again in a moment.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ask an owner' }));
    expect(within(dialog).getByRole('alert').textContent).toBe('');
  });

  it('past the hourly limit names the minute, and a press still past it names it again (sc-171229)', async () => {
    await refused('liveLimited');
    const dialog = screen.getByRole('dialog', { name: 'Your plan allows 2 live events at once' });
    const line = within(dialog).getByRole('alert').textContent ?? '';

    expect(line).toMatch(/^Not sent\. Try again at \d\d:\d\d\.$/u);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ask an owner' }));
    expect(within(dialog).getByRole('alert').textContent).toBe('');
    expect(await within(dialog).findByText(line, undefined, { timeout: 3000 })).toBeDefined();
    expect(within(dialog).getByRole('button', { name: 'Ask an owner' })).toBeDefined();
  });

  it('sends once the stand-in is no longer past the limit (sc-171229)', async () => {
    await refused('liveLimited');
    const dialog = screen.getByRole('dialog', { name: 'Your plan allows 2 live events at once' });

    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Past the hourly limit/u }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ask an owner' }));
    expect(
      await within(dialog).findByText(
        'The owners have been sent the link to Compare plans.',
        undefined,
        { timeout: 3000 },
      ),
    ).toBeDefined();
  });

  it('offers only Ask an owner and Not now on an invitation accepted, whatever the role', async () => {
    await refused('accept');
    const dialog = screen.getByRole('dialog', { name: 'Every team seat at Ìrè Events is in use' });

    expect(within(dialog).getByRole('button', { name: 'Ask an owner' })).toBeDefined();
    expect(within(dialog).getByRole('button', { name: 'Not now' })).toBeDefined();
    expect(within(dialog).queryByRole('button', { name: 'Change plan' })).toBeNull();
  });

  it('offers only Remove a guest under the ceiling', async () => {
    await refused('ceilingImport');
    const dialog = screen.getByRole('dialog', { name: 'An event can have up to 10,000 people' });

    expect(within(dialog).getByRole('link', { name: 'Go to the guest list' })).toBeDefined();
    expect(within(dialog).queryByRole('button', { name: 'Change plan' })).toBeNull();
    expect(within(dialog).queryByRole('button', { name: 'Ask an owner' })).toBeNull();
  });

  it('closes on its way back, leaving the page as it was', async () => {
    await refused('inviteManage');
    const dialog = screen.getByRole('dialog', { name: 'Your plan allows 3 team seats' });

    expect(within(dialog).getByRole('link', { name: /Withdraw an invitation/u })).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Back to the invitation' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Show the refusal again' })).toBeDefined();
  });

  it.each([
    [
      'liveSolo',
      'Your plan allows 10 live events at once',
      'Agency allows 30 live events at once.',
      'Move to Agency…',
    ],
    [
      'liveAgency',
      'Your plan allows 30 live events at once',
      'Enterprise has no limit on live events.',
      'Change plan',
    ],
    ['inviteManage', 'Your plan allows 3 team seats', 'Agency allows 10 team seats.', 'Buy Agency'],
    [
      'liveNotSold',
      'Your plan allows 2 live events at once',
      'Solo allows 10 live events at once.',
      'Talk to us',
    ],
  ])(
    'names the lowest plan on %s, with its button (sc-181860)',
    async (state, title, line, button) => {
      await refused(state);
      const dialog = screen.getByRole('dialog', { name: title });

      expect(within(dialog).getByText(line)).toBeDefined();
      expect(within(dialog).getByRole('button', { name: button })).toBeDefined();
    },
  );

  it('names Agency to anyone else on Solo, with Ask an owner and no buy (sc-181860)', async () => {
    await refused('liveSoloOther');
    const dialog = screen.getByRole('dialog', { name: 'Your plan allows 10 live events at once' });

    expect(within(dialog).getByText('Agency allows 30 live events at once.')).toBeDefined();
    expect(within(dialog).getByRole('button', { name: 'Ask an owner' })).toBeDefined();
    expect(within(dialog).queryByRole('button', { name: /Move to Agency|Buy/u })).toBeNull();
  });

  it.each([
    [
      'liveSoloRenewing',
      'Your plan allows 10 live events at once',
      'Agency allows 30 live events at once.',
    ],
    ['inviteSoloRenewing', 'Your plan allows 3 team seats', 'Agency allows 10 team seats.'],
  ])(
    '%s: the renewal cutoff takes Move to Agency’s place with why (sc-181860, #186297)',
    async (state, title, line) => {
      await refused(state);
      const dialog = screen.getByRole('dialog', { name: title });

      expect(within(dialog).getByText(line)).toBeDefined();
      expect(
        within(dialog).getByText(
          'Your renewal is being processed. You can change plans once renewal finishes and your subscription is active.',
        ),
      ).toBeDefined();
      expect(within(dialog).queryByRole('button', { name: /Move to Agency/u })).toBeNull();
      expect(within(dialog).queryByRole('link', { name: 'Plan and billing' })).toBeNull();
    },
  );

  it.each([
    ['liveSoloCancelling', 'Your plan allows 10 live events at once'],
    ['inviteSoloCancelling', 'Your plan allows 3 team seats'],
  ])(
    '%s: a scheduled cancellation shows Moving to Free and Plan and billing, no move (sc-181860, #186297)',
    async (state, title) => {
      await refused(state);
      const dialog = screen.getByRole('dialog', { name: title });

      expect(within(dialog).getByText('Moving to Free on 8 January 2027.')).toBeDefined();
      const billing = within(dialog).getByRole('link', { name: 'Plan and billing' });
      expect(billing.parentElement?.classList.contains('is-stacked')).toBe(true);
      expect(within(dialog).queryByRole('button', { name: /Move to Agency/u })).toBeNull();
    },
  );
});
