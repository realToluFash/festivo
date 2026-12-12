import { fireEvent, render, screen, within } from '@testing-library/react';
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

async function at(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });

  render(<RouterProvider router={router} />);

  return router;
}

async function guests(path: string) {
  const router = await at(path);

  await screen.findByRole('heading', { level: 1, name: 'Guests' }, WAIT);

  return router;
}

function bar(): HTMLElement {
  return screen.getByRole('region', { name: 'Selected guests' });
}

function chips(): string[] {
  return within(screen.getByRole('list', { name: 'Chosen guests' }))
    .getAllByRole('listitem')
    .map((one) => one.textContent ?? '');
}

async function newMessage(): Promise<void> {
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
  await screen.findByRole('list', { name: 'Chosen guests' }, WAIT);
}

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
  resetInbox();
});

describe('Send reminder from the bar (sc-3981)', () => {
  it('sits on the bar beside its other actions', SLOW, async () => {
    await guests('/demo/guests/many?state=some');

    expect(
      within(bar())
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual([
      'Mark as invited',
      'Send reminder',
      'Add to group',
      'Remove from the list',
      'Clear',
    ]);
  });

  it.each(['remindNoMessages', 'remindCantSend'])(
    'is not on the bar for %s, the rest of it as before',
    SLOW,
    async (state) => {
      await guests(`/demo/guests/many?state=${state}`);

      expect(within(bar()).queryByRole('button', { name: 'Send reminder' })).toBeNull();
      expect(within(bar()).getByRole('button', { name: 'Add to group' })).toBeDefined();
    },
  );

  it(
    'opens New message with only the guests with no reply, blank, and says who it left out',
    SLOW,
    async () => {
      const router = await guests('/demo/guests/many?state=remind');

      fireEvent.click(within(bar()).getByRole('button', { name: 'Send reminder' }));
      await newMessage();

      expect(router.state.location.pathname).toBe(MESSAGES);
      expect(chips()).toEqual([
        'Dr Emeka Nwosu',
        'Tomás Ferreira',
        'Nadia Haddad',
        'Oluwaseun Ajayi',
      ]);
      expect(
        await screen.findByText(
          'Left out: 3 have replied and 2 were never sent an invitation.',
          {},
          WAIT,
        ),
      ).toBeDefined();
      expect(screen.getByRole('textbox', { name: /^Subject/u })).toHaveProperty('value', '');
    },
  );

  it('shows no line when nobody was left out', SLOW, async () => {
    await at('/demo/guests/many?state=remindAll');
    await newMessage();

    expect(chips()).toHaveLength(4);
    expect(document.querySelector('.mgc-left')?.textContent).toBe('');
  });

  it(
    'opens nothing when everyone selected is left out, and keeps the selection',
    SLOW,
    async () => {
      const router = await guests('/demo/guests/many?state=some');

      fireEvent.click(screen.getByRole('checkbox', { name: /Tomás Ferreira/u }));
      fireEvent.click(screen.getByRole('checkbox', { name: /Nadia Haddad/u }));
      fireEvent.click(screen.getByRole('checkbox', { name: /Oluwaseun Ajayi/u }));
      fireEvent.click(within(bar()).getByRole('button', { name: 'Send reminder' }));

      expect(router.state.location.pathname).toBe('/demo/guests/many');
      expect(screen.getByText('Nobody to remind.')).toBeDefined();
      expect(screen.getByText('1 has replied.')).toBeDefined();
      expect(screen.getByRole('checkbox', { name: /Sophie Laurent/u })).toHaveProperty(
        'checked',
        true,
      );
    },
  );
});

describe('Send reminder on a guest’s details (sc-3981)', () => {
  it(
    'follows Send invitation for a guest with no reply, opening New message with them alone',
    SLOW,
    async () => {
      await guests('/demo/guests?state=inviteGuestInvited');

      const section = screen.getByRole('region', { name: 'Invitation' });

      expect(
        [...section.querySelectorAll('.gs-do .desk-row-name')]
          .map((one) => one.textContent)
          .slice(0, 2),
      ).toEqual(['Send invitation', 'Send reminder']);
      fireEvent.click(within(section).getByRole('button', { name: /^Send reminder/u }));
      await newMessage();

      expect(chips()).toEqual(['Dr Emeka Nwosu']);
    },
  );

  it.each(['guestComing', 'notYetInvited', 'guestNoMessages'])(
    'offers none on %s',
    SLOW,
    async (state) => {
      await guests(`/demo/guests?state=${state}`);

      expect(screen.queryByRole('button', { name: /^Send reminder/u })).toBeNull();
    },
  );
});
