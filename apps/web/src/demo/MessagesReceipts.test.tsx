import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { ANSWER_MS, LANDS_MS } from './Messages.tsx';
import { resetSample } from './events.ts';
import { FOLLOW_UP, MW, NEW_ADDRESS, resetInbox } from './messages.ts';
import { UNCONFIRMED_STATES } from './messagesUnconfirmed.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/messages';

async function messages(state: string) {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
}

const passes = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const receipts = () =>
  [...document.querySelectorAll<HTMLElement>('.mg-receipt')].map((one) => ({
    words: one.querySelector('.mg-receipt-words')?.textContent,
    bar: one.querySelector('.mg-bar') != null,
    who: within(one).getByRole('button', { name: 'Who it reached' }),
  }));
const heading = () => screen.getByRole('heading', { level: 2, name: /^Reached / }).textContent;
const row = (name: string) => screen.getByText(name).closest('li') as HTMLElement;
const press = (name: string | RegExp, within_: HTMLElement = document.body) =>
  fireEvent.click(within(within_).getByRole('button', { name }));
const openWho = (at: number) => fireEvent.click(receipts()[at]!.who);
const back = () => fireEvent.click(document.querySelector<HTMLElement>('.desk-back')!);
const words = () => receipts().map((one) => one.words);

const FIRST = 'Reached 93 of 96 · seen by 41 on their page';
const SECOND = 'Reached 91 of 96 · seen by 12 on their page';

describe('A receipt under each message sent, on the page (sc-205047)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it(
    'shows the bar, the count and Who it reached under each, and opens each’s own',
    SLOW,
    async () => {
      await messages('twoReceipts');

      expect(words()).toEqual([FIRST, SECOND]);
      expect(receipts().every((one) => one.bar)).toBe(true);

      openWho(0);
      expect(heading()).toBe('Reached 93 of 96');
      expect(screen.getByText('Priyanka Nair')).toBeDefined();
      expect(screen.queryByText('Yuki Tanaka')).toBeNull();
      back();
      openWho(1);
      expect(heading()).toBe('Reached 91 of 96');
      expect(screen.getByText('Yuki Tanaka')).toBeDefined();
      back();
      openWho(0);
      expect(heading()).toBe('Reached 93 of 96');
    },
  );

  it.each([0, 1])('marks a guest in both on message %i only, then undoes it', SLOW, async (at) => {
    await messages('twoReceipts');
    const was = words();
    openWho(at);
    press('Mark as told in person', row('Tomás Ferreira'));
    expect(heading()).toBe(`Reached ${[94, 92][at]} of 96`);
    back();
    expect(words()[1 - at]).toBe(was[1 - at]);
    expect(words()[at]).not.toBe(was[at]);
    openWho(at);
    press('Undo', row('Tomás Ferreira'));
    back();
    expect(words()).toEqual(was);
  });

  it.each([0, 1])(
    'sends message %i again to a new address and counts it there',
    SLOW,
    async (at) => {
      await messages('twoReceipts');
      const was = words();
      openWho(at);
      press('Fix email address', row('Tomás Ferreira'));
      fireEvent.change(screen.getByRole('textbox'), { target: { value: NEW_ADDRESS } });
      press('Save');
      press('Send to Tomás Ferreira again');
      expect(within(row('Tomás Ferreira')).getByText(/^Email · Sent/)).toBeDefined();
      await passes(LANDS_MS);
      expect(within(row('Tomás Ferreira')).getByText('Email · Delivered')).toBeDefined();
      back();
      expect(words()[at]).toMatch(`Reached ${[94, 92][at]} of 96`);
      expect(words()[1 - at]).toBe(was[1 - at]);
    },
  );

  it.each([
    [0, 'Resend to the 3 not reached', /^Send to (1|one) person$/, 94],
    [1, 'Resend to the 5 not reached', 'Send to 2 people', 93],
  ] as const)('resends message %i to its own guests', SLOW, async (at, resend, send, now) => {
    await messages('twoReceipts');
    const was = words();
    openWho(at);
    press(resend);
    expect(words()).toEqual(was);
    press(send);
    await passes(LANDS_MS);
    expect(words()[at]).toMatch(`Reached ${now} of 96`);
    expect(words()[1 - at]).toBe(was[1 - at]);
  });

  it(
    'keeps the first message’s receipt beside a follow-up in every state',
    { timeout: 60000 },
    async () => {
      for (const { key } of UNCONFIRMED_STATES) {
        await messages(key);
        expect(words()[0], key).toBe('Reached 94 of 96 · seen by 41 on their page');
        expect(receipts()[0]?.bar, key).toBe(true);
        expect(screen.getByText(FOLLOW_UP), key).toBeDefined();
        cleanup();
        vi.useRealTimers();
        resetInbox();
      }
    },
  );

  it('counts a follow-up that went as its own Who it reached does', SLOW, async () => {
    await messages('unconfirmedWent');
    for (let second = 0; second < 11; second += 1) await passes(1000);

    expect(words()).toEqual([
      'Reached 94 of 96 · seen by 41 on their page',
      'Reached 91 of 96 · seen by 3 on their page',
    ]);
    openWho(1);
    expect(heading()).toBe('Reached 91 of 96');
  });

  it('keeps a restored draft through Who it reached and a resend', SLOW, async () => {
    const box = () => screen.getByRole('textbox', { name: 'Message' }).textContent;

    await messages('unconfirmedCancelled');
    for (let second = 0; second < 20; second += 1) await passes(1000);
    expect(box()).toBe(FOLLOW_UP);

    openWho(0);
    expect(heading()).toBe('Reached 94 of 96');
    back();
    expect(box()).toBe(FOLLOW_UP);
    expect(screen.getByText(MW.cancelled)).toBeDefined();

    openWho(0);
    press(/^Resend to the /);
    press('Back to Who it reached', screen.getByRole('alertdialog'));
    back();
    expect(box()).toBe(FOLLOW_UP);
  });

  it('keeps a follow-up being written through a resend that goes', SLOW, async () => {
    const box = () => screen.queryByRole('textbox', { name: 'Message' })?.textContent;

    await messages('twoReceipts');
    fireEvent.change(document.querySelector('.mg-mini-field')!, { target: { value: 'Gates' } });
    expect(box()).toBe('Gates');
    openWho(0);
    press(/^Resend to the /);
    expect(box()).toBeUndefined();
    press(/^Send to /, screen.getByRole('alertdialog'));
    expect(box()).toBe('Gates');
    await passes(LANDS_MS);
    expect(words()[0]).toMatch('Reached 94 of 96');
    expect(box()).toBe('Gates');
  });

  it.each(['before', 'after'])(
    'keeps Parking’s receipt when Cancel is pressed %s its resend check opens',
    SLOW,
    async (when) => {
      const box = () => screen.queryByRole('textbox', { name: 'Message' })?.textContent;
      const check = () => {
        openWho(0);
        press(/^Resend to the /);
      };

      await messages('conversation');
      fireEvent.click(document.querySelector<HTMLElement>('[data-focus="row:parking"]')!);
      const was = words()[0];
      fireEvent.change(document.querySelector('.mg-mini-field')!, { target: { value: 'Gates' } });
      press('Send');
      press(/^Send to /);
      await passes(ANSWER_MS);
      if (when === 'after') check();
      press('Cancel');
      if (when === 'before') check();
      expect(screen.getByRole('alertdialog')).toBeDefined();
      await passes(ANSWER_MS);

      expect(box()).toBe('Gates');
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(words()).toEqual([was]);
      expect(receipts()[0]?.bar).toBe(true);
    },
  );

  it.each(['sentAgain', 'trySmsSent', 'resendLeftOut', 'resendShortAsk'])(
    'leaves %s as it opened',
    SLOW,
    async (state) => {
      await messages(state);
      const pane = () => document.querySelector('.mg-pane')?.textContent;
      const was = pane();

      expect(was).toMatch(/in progress/i);
      await passes(LANDS_MS * 2);
      expect(pane()).toBe(was);
    },
  );

  it('still lands what the host sends from a state that opened on a Send again', SLOW, async () => {
    await messages('sentAgain');
    press('Fix email address', row('Yuki Tanaka'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'yuki@example.com' } });
    press('Save');
    press('Send to Yuki Tanaka again');
    const was = heading();
    await passes(LANDS_MS);
    expect(heading()).not.toBe(was);
    expect(screen.queryByText('Yuki Tanaka')).toBeNull();
    expect(row('Tomás Ferreira')).toBeDefined();
  });
});
