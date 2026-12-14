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
      'Send invitations',
      'Send reminder',
      'Add to group',
      'Remove from the list',
      'Clear',
    ]);
  });

  it.each([
    ['remindNoMessages', ['Mark as invited', 'Add to group', 'Remove from the list', 'Clear']],
    ['remindCantSend', ['Add to group', 'Remove from the list', 'Clear']],
  ])('is not on the bar for %s, the rest of it as before', SLOW, async (state, buttons) => {
    await guests(`/demo/guests/many?state=${state}`);

    expect(
      within(bar())
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(buttons);
  });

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
          '3 guests who have replied were left out. 2 guests who were never sent an invitation were left out.',
          {},
          WAIT,
        ),
      ).toBeDefined();
      expect(screen.getByRole('textbox', { name: /^Subject/u })).toHaveProperty('value', '');
      expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe('');
    },
  );

  it.each([
    ['remindReplied', '3 guests who have replied were left out.'],
    ['remindNotInvited', '2 guests who were never sent an invitation were left out.'],
    [
      'remindBoth',
      '3 guests who have replied were left out. 2 guests who were never sent an invitation were left out.',
    ],
  ])('says on %s who was left out, a sentence per reason', SLOW, async (state, words) => {
    await at(`/demo/guests/many?state=${state}`);
    await newMessage();

    await screen.findByText(words, {}, WAIT);
    expect(document.querySelector('.mgc-left-words')?.textContent).toBe(words);
  });

  it.each(['remindBoth', 'some'])(
    'keeps ?locale= on the way from %s to New message',
    SLOW,
    async (state) => {
      const router = await at(`/demo/guests/many?state=${state}&locale=fr`);

      if (state === 'some') {
        const frenchBar = await screen.findByRole('region', { name: 'Invités sélectionnés' }, WAIT);

        fireEvent.click(within(frenchBar).getByRole('button', { name: 'Envoyer un rappel' }));
      }
      await waitFor(() => expect(router.state.location.pathname).toBe(MESSAGES), WAIT);

      expect(router.state.location.search).toBe('?locale=fr');
    },
  );

  it.each([
    [
      'fr',
      '3 invités qui ont déjà répondu ont été écartés. 2 invités qui n’ont jamais reçu d’invitation ont été écartés.',
      'Modifier',
    ],
    [
      'pt',
      '3 convidados que já responderam ficaram de fora. 2 convidados que nunca receberam um convite ficaram de fora.',
      'Alterar',
    ],
  ])('says who was left out, and Change, in ?locale=%s', SLOW, async (locale, words, change) => {
    await at(`/demo/guests/many?state=remindBoth&locale=${locale}`);
    await newMessage();

    await screen.findByText(words, {}, WAIT);
    const line = document.querySelector('.mgc-left-line');

    expect(line?.getAttribute('lang')).toBe(locale);
    expect(line?.querySelector('button')?.textContent).toBe(change);
  });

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
      expect(screen.getByText('1 selected guest has replied.')).toBeDefined();
      expect(screen.getByRole('checkbox', { name: /Sophie Laurent/u })).toHaveProperty(
        'checked',
        true,
      );
    },
  );

  it('says on remindNobody why nobody is left, a line per reason', SLOW, async () => {
    await guests('/demo/guests/many?state=remindNobody');

    expect(
      [...document.querySelectorAll('.gm-line.is-quiet p > span')].map((one) => one.textContent),
    ).toEqual([
      'Nobody to remind.',
      '3 selected guests have replied.',
      '2 selected guests were never sent an invitation.',
    ]);
  });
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

  it('offers it with messages.manage alone, without guests.manage', SLOW, async () => {
    await guests('/demo/guests?state=guestMessagesOnly');

    const section = screen.getByRole('region', { name: 'Invitation' });

    expect(
      [...section.querySelectorAll('.gs-do .desk-row-name')].map((one) => one.textContent),
    ).toEqual(['Send reminder']);
    fireEvent.click(within(section).getByRole('button', { name: /^Send reminder/u }));
    await newMessage();

    expect(chips()).toEqual(['Dr Emeka Nwosu']);
  });

  it('offers none to door staff who open a guest with no reply', SLOW, async () => {
    await guests('/demo/guests?state=staffBefore');

    fireEvent.click(screen.getByRole('link', { name: /^Dr Emeka Nwosu/u }));

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Dr Emeka Nwosu' }, WAIT),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: /^Send reminder/u })).toBeNull();
  });

  it.each(['guestComing', 'notYetInvited', 'guestNoMessages', 'needsViewer', 'flaggedViewer'])(
    'offers none on %s',
    SLOW,
    async (state) => {
      await guests(`/demo/guests?state=${state}`);

      expect(screen.queryByRole('button', { name: /^Send reminder/u })).toBeNull();
    },
  );
});
