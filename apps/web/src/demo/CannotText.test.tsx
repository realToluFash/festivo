import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { changeLanguage, t } from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { NEW_MESSAGE, resetInbox } from './messages.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const REACH = 'SMS reaches 1 of 3 · 2 in countries we can’t text';
const RYAN = 'Ryan Cole · SMS unavailable (United States)';
const TOLA = 'Tola Bakare · SMS unavailable (Nigeria)';

function open(at: string): void {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [at] })} />);
}

async function messages(state: string): Promise<void> {
  open(`/demo/events/evt-wed-4/messages?state=${state}`);
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
}

async function makeLive(state: string, name: string): Promise<HTMLElement> {
  open(`/demo/events/evt-draft-4?state=${state}`);

  return screen.findByRole('alertdialog', { name }, WAIT);
}

const press = (name: string | RegExp, box: HTMLElement = document.body) =>
  fireEvent.click(within(box).getByRole('button', { name }));

function statusWith(words: string): HTMLElement | undefined {
  return screen.queryAllByRole('status').find((one) => one.textContent?.includes(words));
}

describe('Guests we can’t text, on the web (sc-201616)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => {
    cleanup();
  });

  it(
    'names them in one status under the reach line, gone with SMS and back with it',
    SLOW,
    async () => {
      await messages('cannotTextLine');
      expect(statusWith(REACH)?.textContent).toContain(RYAN);

      fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));
      expect(statusWith('SMS reaches')).toBeUndefined();

      fireEvent.click(screen.getByRole('checkbox', { name: 'SMS' }));
      expect(statusWith(REACH)?.textContent).toContain(RYAN);
    },
  );

  it('names them once while the check is open, with the credits and the wait', SLOW, async () => {
    await messages('cannotTextCheck');
    const check = await screen.findByRole('alertdialog', {}, WAIT);

    expect(screen.getAllByText(RYAN)).toHaveLength(1);
    expect(within(check).getByText(RYAN)).toBeDefined();
    expect(within(check).getByText(/^Texts use 9 credits\./u)).toBeDefined();
    expect(within(check).getByText(/^The text to 1 person waits until 09:00/u)).toBeDefined();
  });

  it('opens See all in place once more than two are named', SLOW, async () => {
    await messages('cannotTextStopped');
    press('Change it', await screen.findByRole('alertdialog', {}, WAIT));

    expect(screen.queryByText(TOLA)).toBeNull();
    press('See all 3');
    expect(screen.getByText(TOLA)).toBeDefined();
    await waitFor(() => expect(document.activeElement?.getAttribute('role')).toBe('status'), WAIT);

    const sms = screen.getByRole('checkbox', { name: 'SMS' });

    sms.focus();
    fireEvent.click(sms);
    fireEvent.click(sms);
    expect(screen.getByText(TOLA)).toBeDefined();
    expect(document.activeElement).toBe(sms);
  });

  it('names the guest who stopped texts as the check opens', SLOW, async () => {
    await messages('cannotTextStopped');
    const check = await screen.findByRole('alertdialog', {}, WAIT);

    expect(within(check).getByText('Grace Mensah · Stopped texts')).toBeDefined();
    expect(within(check).getByRole('button', { name: 'See all 3' })).toBeDefined();
  });

  it.each(['cannotTextCheck', 'cannotTextInviteCheck'])(
    'keeps one status in the check while SMS goes and comes back, in %s',
    SLOW,
    async (state) => {
      await messages(state);
      const check = await screen.findByRole('alertdialog', {}, WAIT);
      const status = within(check)
        .getAllByRole('status')
        .find((one) => one.textContent.includes(REACH))!;
      const sms = () => within(check).getByRole('checkbox', { name: 'SMS' });

      expect(status.textContent).toContain(REACH);

      expect(status.textContent).toContain(RYAN);

      fireEvent.click(sms());
      expect(status.isConnected).toBe(true);
      expect(status.textContent).toBe('');

      fireEvent.click(sms());
      await waitFor(() => expect(status.textContent).toContain(REACH), WAIT);
      expect(status.isConnected).toBe(true);
      expect(status.textContent).toContain(RYAN);
      expect(status.textContent).toContain(TOLA);
    },
  );

  it(
    'turns Send into the refusal when an invitation’s last country closes, read out with focus on it',
    SLOW,
    async () => {
      await messages('cannotTextInviteCloses');
      press('Send to 3 people', await screen.findByRole('alertdialog', {}, WAIT));

      const alert = await screen.findByRole('alert', {}, WAIT);

      expect(alert.textContent).toBe(
        'None of the 3 guests can be reached. Add an email address for them in Guests.',
      );
      await waitFor(
        () =>
          expect(document.activeElement?.textContent).toBe('The invitations cannot be sent yet.'),
        WAIT,
      );
      expect(screen.queryByRole('button', { name: 'Send to 3 people' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Change it' })).toBeDefined();
    },
  );

  it('remembers the closed countries in a follow-up’s check', SLOW, async () => {
    await messages('cannotTextNotSent');
    await screen.findByRole('heading', { name: 'Reached 2 of 4' }, WAIT);
    press(NEW_MESSAGE.subject);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Write a follow-up' }, WAIT), {
      target: { value: 'See you there' },
    });
    press('Send');

    const check = await screen.findByRole('alertdialog', {}, WAIT);
    const status = statusWith('SMS reaches 1 of 4 · 3 in countries we can’t text');

    expect(within(check).getByRole('checkbox', { name: 'SMS', checked: true })).toBeDefined();
    expect(status?.textContent).toContain(RYAN);
    expect(status?.textContent).toContain(TOLA);
  });

  it(
    'updates the country and provider-code reason when the shown language changes',
    SLOW,
    async () => {
      await messages('cannotTextFailed');
      const failed = await screen.findByRole('region', { name: 'Failed · 1' }, WAIT);

      expect(failed.textContent).toContain('SMS unavailable (Nigeria, 21408)');

      try {
        await act(async () => {
          await changeLanguage('pt');
        });

        expect(failed.textContent).toContain(
          t('eventMessages.smsCountryUnavailableCode', { country: 'Nigéria', code: '21408' }),
        );
      } finally {
        cleanup();
        await changeLanguage('en');
      }
    },
  );

  it('groups Who it reached with the reason under each name', SLOW, async () => {
    await messages('cannotTextNotSent');
    expect(await screen.findByRole('heading', { name: 'Reached 2 of 4' }, WAIT)).toBeDefined();

    const cant = screen.getByRole('region', { name: 'Can’t be told · 1' });

    expect(cant.textContent).toContain('Sade Okafor');
    expect(cant.textContent).toContain('SMS unavailable (Nigeria)');
    expect(within(cant).queryByRole('button', { name: 'Try SMS instead' })).toBeNull();
  });

  it(
    'refuses Send by SMS in the row once the country closes, read out with focus on it',
    SLOW,
    async () => {
      await messages('cannotTextNotSentCloses');
      const cant = await screen.findByRole('region', { name: 'Can’t be told · 1' }, WAIT);

      press('Send by SMS', cant);

      const alert = await within(cant).findByRole('alert', {}, WAIT);
      expect(alert.textContent).toBe('SMS unavailable (Nigeria)');
      await waitFor(() => expect(document.activeElement).toBe(alert), WAIT);
      expect(screen.queryByRole('button', { name: 'Try SMS instead' })).toBeNull();
      expect(within(cant).getByRole('button', { name: 'Add an email address' })).toBeDefined();
      expect(within(cant).getByRole('button', { name: 'Mark as told in person' })).toBeDefined();
    },
  );

  it('says why before the credits in Make live', SLOW, async () => {
    const box = await makeLive('makeLiveCannotText', 'Send invitations to 3 guests now?');
    const words = box.textContent ?? '';

    expect(words.indexOf(REACH)).toBeGreaterThan(-1);
    expect(words.indexOf(REACH)).toBeLessThan(words.indexOf('Texts use 18 credits.'));
    expect(words).toContain('Up to about 36 credits if nobody answers.');
  });

  it(
    'turns the offer into the alert when the last country closes, with Close alone',
    SLOW,
    async () => {
      const box = await makeLive('makeLiveCannotTextCloses', 'Send invitations to 3 guests now?');

      press('Send them', box);

      const refused = await screen.findByRole(
        'alertdialog',
        { name: 'The invitations cannot be sent yet.' },
        WAIT,
      );

      expect(refused.textContent).toContain('Add an email address for them in Guests.');
      expect(refused.textContent).toContain('SMS reaches 0 of 3 · 3 in countries we can’t text');
      expect(refused.textContent).toContain('and 1 more');
      expect(
        within(refused)
          .getAllByRole('button')
          .map((one) => one.textContent),
      ).toEqual(['Close']);
      await waitFor(
        () =>
          expect(document.activeElement?.textContent).toBe('The invitations cannot be sent yet.'),
        WAIT,
      );
    },
  );
});
