import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { resetInbox } from './messages.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/messages';
const WORDS = 'Thank you, see you there.';

async function messages(state: string): Promise<void> {
  const router = createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] });

  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
}

function answer(): HTMLTextAreaElement {
  return screen.getByRole('textbox', { name: 'Your answer' });
}

function send(): void {
  fireEvent.change(answer(), { target: { value: WORDS } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
}

describe('a request that did not go (sc-3976, #179022)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => {
    cleanup();
  });

  it(
    'keeps an answer that did not go, says so beside Send, and sends it the next time',
    SLOW,
    async () => {
      await messages('answerOffline');
      send();

      expect((await screen.findByRole('alert', {}, WAIT)).textContent).toBe(
        'Not sent. Check your connection and try again.',
      );
      expect(answer().value).toBe(WORDS);
      expect(screen.queryByText(WORDS, { selector: 'p' })).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Send' }));

      expect(screen.queryByText('Not sent. Check your connection and try again.')).toBeNull();
      expect(answer().value).toBe('');
    },
  );

  it('asks for Send again when nobody knows if the answer went', SLOW, async () => {
    await messages('answerUnconfirmed');
    send();

    expect((await screen.findByRole('alert', {}, WAIT)).textContent).toBe(
      'Soirely could not confirm this was sent. Press Send again. Nobody is told twice.',
    );
    expect(answer().value).toBe(WORDS);
  });

  it('refuses every Send once the permission is gone, the words kept', SLOW, async () => {
    await messages('answerRole');
    send();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect((await screen.findByRole('alert', {}, WAIT)).textContent).toBe(
      'Nothing was sent. Your role does not include the permission this needs.',
    );
    expect(answer().value).toBe(WORDS);
  });

  it('says Mark as done did not save, and leaves the conversation where it was', SLOW, async () => {
    await messages('markDoneFailed');
    const list = screen.getByRole('region', { name: 'Messages' });
    const needs = within(list).getByRole('heading', { name: /^Needs you/u }).textContent;

    fireEvent.click(screen.getByRole('button', { name: 'Mark as done' }));

    expect((await screen.findByRole('alert', {}, WAIT)).textContent).toBe(
      'Not marked done. It is still in Needs you. Check your connection and try again.',
    );
    expect(within(list).getByRole('heading', { name: /^Needs you/u }).textContent).toBe(needs);
  });

  it('says Mark as waiting did not save', SLOW, async () => {
    await messages('markWaitingFailed');
    fireEvent.click(screen.getByRole('button', { name: 'Mark as waiting' }));

    expect((await screen.findByRole('alert', {}, WAIT)).textContent).toBe(
      'Not marked as waiting. It is still in Done. Try again in a moment.',
    );
  });

  it('says E did not mark it done either, then marks it done the next time', SLOW, async () => {
    await messages('markDoneFailed');
    const list = screen.getByRole('region', { name: 'Messages' });
    const needs = within(list).getByRole('heading', { name: /^Needs you/u }).textContent;

    screen.getByRole('button', { name: 'Mark as done' }).focus();
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'e' });

    expect((await screen.findByRole('alert', {}, WAIT)).textContent).toBe(
      'Not marked done. It is still in Needs you. Check your connection and try again.',
    );
    expect(within(list).getByRole('heading', { name: /^Needs you/u }).textContent).toBe(needs);

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'e' });

    expect(within(list).getByRole('heading', { name: /^Needs you/u }).textContent).not.toBe(needs);
  });

  it('says E did not mark it as waiting either', SLOW, async () => {
    await messages('markWaitingFailed');
    screen.getByRole('button', { name: 'Mark as waiting' }).focus();
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'e' });

    expect((await screen.findByRole('alert', {}, WAIT)).textContent).toBe(
      'Not marked as waiting. It is still in Done. Try again in a moment.',
    );
  });

  it('keeps Who is this? open with the pick when Choose the guest is refused', SLOW, async () => {
    await messages('chooseGuestFailed');
    fireEvent.click(screen.getByRole('button', { name: 'Choose the guest' }));
    const dialog = await screen.findByRole('dialog', { name: 'Who is this?' }, WAIT);

    fireEvent.click(within(dialog).getByRole('button', { name: 'This is Camille Dubois' }));

    expect(within(dialog).getByRole('alert').textContent).toMatch(
      /^Not saved\. .+ is still not matched to a guest\. Your role does not include the permission this needs\.$/u,
    );
  });

  it(
    'asks to try Change guest again when its outcome is unknown, then saves it',
    SLOW,
    async () => {
      await messages('changeGuestFailed');
      fireEvent.click(screen.getByRole('button', { name: 'Change guest' }));
      const dialog = await screen.findByRole('dialog', { name: 'Who is this?' }, WAIT);
      const confirm = within(dialog).getByRole('button', { name: /^This is / });

      fireEvent.click(confirm);

      expect(within(dialog).getByRole('alert').textContent).toBe(
        'Soirely could not confirm this was saved. Try again. Doing it twice changes nothing.',
      );

      fireEvent.click(confirm);

      expect(screen.queryByRole('dialog', { name: 'Who is this?' })).toBeNull();
    },
  );
});
