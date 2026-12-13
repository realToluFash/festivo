import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { resetInbox } from './messages.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const MESSAGES = '/demo/events/evt-wed-4/messages';

function at(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });

  render(<RouterProvider router={router} />);

  return router;
}

async function guests(path: string) {
  const router = at(path);

  await screen.findByRole('heading', { level: 1, name: 'Guests' }, WAIT);

  return router;
}

function bar(): HTMLElement {
  return screen.getByRole('region', { name: 'Selected guests' });
}

function buttons(): (string | null)[] {
  return within(bar())
    .getAllByRole('button')
    .map((one) => one.textContent);
}

function card(): HTMLElement {
  return screen.getByRole('alertdialog', { name: 'Check it before it goes' });
}

function chips(): string[] {
  return within(screen.getByRole('list', { name: 'Chosen guests' }))
    .getAllByRole('listitem')
    .map((one) => one.textContent ?? '');
}

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
  resetInbox();
});

describe('Send invitations from the selection bar (sc-166734)', () => {
  it('sits after Mark as invited, which stays the primary pill', SLOW, async () => {
    await guests('/demo/guests/many?state=invite');

    expect(buttons()).toEqual([
      'Mark as invited',
      'Send invitations',
      'Send reminder',
      'Add to group',
      'Remove from the list',
      'Clear',
    ]);
    expect(within(bar()).getByRole('button', { name: 'Mark as invited' }).className).toContain(
      'is-primary',
    );
    expect(within(bar()).getByRole('button', { name: 'Send invitations' }).className).toContain(
      'is-secondary',
    );
  });

  it('carries six pills and Clear with Assign table', SLOW, async () => {
    await guests('/demo/guests/many?state=inviteSix');

    expect(buttons()).toEqual([
      'Mark as invited',
      'Send invitations',
      'Send reminder',
      'Add to group',
      'Assign table',
      'Remove from the list',
      'Clear',
    ]);
  });

  it.each([
    ['fr', 'Envoyer les invitations', 'Enregistrer les invitations'],
    ['pt', 'Enviar convites', 'Registar convites'],
  ])('uses the list’s own words in ?locale=%s', SLOW, async (locale, invite, mark) => {
    await guests(`/demo/guests/many?state=inviteSix&locale=${locale}`);
    const region = document.querySelector('.gm-bar');

    expect(region?.getAttribute('lang')).toBe(locale);
    expect(region?.querySelector('[data-focus="invite"]')?.textContent).toBe(invite);
    expect(region?.querySelector('[data-focus="mark"]')?.textContent).toBe(mark);
  });

  it.each([
    'inviteWalkIns',
    'invitePaused',
    'inviteFinished',
    'remindNoMessages',
    'remindCantSend',
  ])('is not on the bar for %s', SLOW, async (state) => {
    await guests(`/demo/guests/many?state=${state}`);

    expect(within(bar()).queryByRole('button', { name: 'Send invitations' })).toBeNull();
  });

  it('shows again once a guest who is not a walk-in is ticked', SLOW, async () => {
    await guests('/demo/guests/many?state=inviteWalkIns');

    fireEvent.click(screen.getByRole('checkbox', { name: /^Bisi Adewale/u }));

    expect(within(bar()).getByRole('button', { name: 'Send invitations' })).toBeDefined();
  });

  it(
    'opens the invitation on Choose guests holding the selected guests, never the walk-in',
    SLOW,
    async () => {
      const router = await guests('/demo/guests/many?state=invite');

      fireEvent.click(within(bar()).getByRole('button', { name: 'Send invitations' }));
      await waitFor(() => expect(router.state.location.pathname).toBe(MESSAGES), WAIT);
      await screen.findByRole('list', { name: 'Chosen guests' }, WAIT);

      expect([...chips()].sort()).toEqual([
        'Bisi Adewale',
        'Ngozi Eze',
        'Sophie Laurent',
        'Yusuf Ibrahim',
      ]);
    },
  );

  it('leaves the two already invited out, or sends to all four again', SLOW, async () => {
    at('/demo/guests/many?state=inviteOpenCheck');
    const choice = await screen.findByRole(
      'radiogroup',
      { name: '2 already have their invitation' },
      WAIT,
    );

    expect(card().textContent).toContain('Invited by Soirely’s message, Oct 12');
    expect(card().textContent).toContain('Invited when they replied, Oct 2');
    expect(within(choice).getByRole('radio', { name: 'Leave them out' })).toHaveProperty(
      'checked',
      true,
    );
    expect(within(card()).getByRole('button', { name: 'Send to 2 people' })).toBeDefined();
    fireEvent.click(within(choice).getByRole('radio', { name: 'Send again' }));
    expect(within(card()).getByRole('button', { name: 'Send to 4 people' })).toBeDefined();
  });

  it('offers no choice when nobody chosen is Not yet invited, and sends again', SLOW, async () => {
    at('/demo/guests/many?state=inviteOpenAgain');

    await screen.findByText('2 already have their invitation', {}, WAIT);
    expect(within(card()).queryByRole('radiogroup')).toBeNull();
    expect(within(card()).getByRole('button', { name: 'Send to 2 people' })).toBeDefined();
  });

  it(
    'counts a guest Choose guests adds by their own Invitation, and texts their mobile',
    SLOW,
    async () => {
      at('/demo/guests/many?state=inviteOpen');
      await screen.findByRole('list', { name: 'Chosen guests' }, WAIT);

      fireEvent.click(screen.getByRole('button', { name: /^Choose guests/u }));
      fireEvent.click(screen.getByRole('button', { name: '4 chosen · Change' }));
      const picker = screen.getByRole('dialog', { name: 'Choose guests' });
      fireEvent.click(within(picker).getByRole('checkbox', { name: /^Abena Mensah/u }));
      fireEvent.click(within(picker).getByRole('button', { name: 'Done' }));
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));

      const choice = await screen.findByRole(
        'radiogroup',
        { name: '3 already have their invitation' },
        WAIT,
      );

      expect(within(card()).getByRole('button', { name: 'Send to 2 people' })).toBeDefined();
      fireEvent.click(within(choice).getByRole('radio', { name: 'Send again' }));
      expect(within(card()).getByRole('button', { name: 'Send to 5 people' })).toBeDefined();
    },
  );

  it.each(['fr', 'es', 'pt'])(
    'says the over-2,000 line in the bar’s own language, ?locale=%s',
    SLOW,
    async (locale) => {
      await guests(`/demo/guests/many?state=over&locale=${locale}`);
      const line = document.querySelector('.gm-bar .gm-narrow')?.textContent ?? '';

      expect(line).toContain('2');
      expect(line).not.toContain('You can act on');
    },
  );

  it('does nothing over 2,000 selected', SLOW, async () => {
    const router = await guests('/demo/guests/many?state=over');
    const before = router.state.location;

    fireEvent.click(within(bar()).getByRole('button', { name: 'Send invitations' }));

    expect(router.state.location).toBe(before);
    expect(screen.getByRole('heading', { level: 1, name: 'Guests' })).toBeDefined();
    expect(bar()).toBeDefined();
  });
});
