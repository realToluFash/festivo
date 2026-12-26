import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { resetInbox } from './messages.ts';
import {
  ARRIVED_BEFORE,
  HELD,
  heldAfterSendOf,
  heldCounts,
  heldOpenOf,
  heldSentLines,
  tryHeld,
} from './messagesHeld.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/messages';

async function messages(state: string): Promise<ReturnType<typeof createMemoryRouter>> {
  const router = createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] });

  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);

  return router;
}

const list = (): HTMLElement => screen.getByRole('list', { name: 'Waiting for credits' });
const names = (): string[] =>
  within(list())
    .getAllByRole('listitem')
    .map((one) => one.querySelector('.mg-person-name')?.textContent ?? '');

describe('Waiting for credits (sc-3932)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('tries the queue in its order, and the price never jumps it (Decided, 13 Nov)', () => {
    const costs: Record<string, number> = { chidi: 124, lucia: 18, amaka: 62 };
    const after = tryHeld(ARRIVED_BEFORE, 50, (one) => costs[one.id] ?? 0);

    expect(after.went.map((one) => one.name)).toEqual(['Lucía Ortega']);
    expect(after.waiting.map((one) => one.name)).toEqual(['Chidi Okeke', 'Amaka Eze']);
    expect(after.left).toBe(32);
    expect(heldCounts(HELD)).toBe('SMS · 2, WhatsApp · 4');
  });

  it('says what a send held: one channel’s family, or two lines with the email sentence once, by guests', () => {
    const lines = (state: string) => {
      const held = heldAfterSendOf(state);

      return held == null ? [] : heldSentLines(held);
    };

    expect(lines('heldSentOne')).toEqual([
      '1 WhatsApp message is waiting for credits. The email was sent.',
    ]);
    expect(lines('heldSent')).toEqual([
      '3 WhatsApp messages are waiting for credits. The emails were sent.',
    ]);
    expect(lines('heldSentSms')).toEqual([
      '2 SMS messages are waiting for credits. The emails were sent.',
    ]);
    expect(lines('heldSentSmsOne')).toEqual([
      '1 SMS message is waiting for credits. The email was sent.',
    ]);
    expect(lines('heldSentBoth')).toEqual([
      '2 SMS messages are waiting for credits.',
      '3 WhatsApp messages are waiting for credits. The emails were sent.',
    ]);
    expect(lines('heldSentBothOne')).toEqual([
      '1 SMS message is waiting for credits.',
      '1 WhatsApp message is waiting for credits. The emails were sent.',
    ]);
    expect(lines('heldSentBothSame')).toEqual([
      '1 SMS message is waiting for credits.',
      '1 WhatsApp message is waiting for credits. The email was sent.',
    ]);
    expect(heldOpenOf('heldSentBoth')).toBe(false);
  });

  it(
    'lists every held message in the order held, with Add credits to Plan and billing',
    SLOW,
    async () => {
      await messages('heldList');

      expect(screen.getByRole('heading', { level: 2, name: 'Waiting for credits' })).toBeDefined();
      expect(screen.getByText('In the order they were held.')).toBeDefined();
      expect(names()).toEqual(HELD.map((one) => one.name));
      expect(within(list()).getAllByText('SMS')).toHaveLength(2);
      expect(within(list()).getAllByText('WhatsApp')).toHaveLength(4);
      expect(screen.getByRole('link', { name: 'Add credits' }).getAttribute('href')).toBe(
        '/demo/settings/plan-and-billing',
      );
      expect(screen.queryByRole('button', { name: 'Ask an owner' })).toBeNull();
      expect(screen.queryByText(/credits? ·|held for/i)).toBeNull();
    },
  );

  it('keeps the 124-credit text first once the 18 has gone', SLOW, async () => {
    await messages('heldArrived');

    expect(names()).toEqual(['Chidi Okeke', 'Amaka Eze']);
    expect(
      screen
        .getByRole('button', { name: 'Waiting for credits, SMS · 2' })
        .getAttribute('aria-current'),
    ).toBe('true');
  });

  it('asks the owners once, however often it is pressed', SLOW, async () => {
    await messages('heldAsk');
    vi.useFakeTimers();

    const ask = screen.getByRole('button', { name: 'Ask an owner' });

    fireEvent.click(ask);
    expect(ask.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(ask);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });

    expect(
      screen.getByText('The owners have been sent the link to Plan and billing.'),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Ask an owner' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Add credits' })).toBeNull();
  });

  it('says Not sent under the button, and pressing again clears it', SLOW, async () => {
    await messages('heldAskFailed');

    expect(screen.getByRole('alert').textContent).toBe('Not sent. Try again in a moment.');
    fireEvent.click(screen.getByRole('button', { name: 'Ask an owner' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('past the hourly limit says when it can be sent again (sc-171229)', SLOW, async () => {
    await messages('heldAskLimited');

    expect(screen.getByRole('alert').textContent).toMatch(/^Not sent\. Try again at \d\d:\d\d\.$/u);
    fireEvent.click(screen.getByRole('button', { name: 'Ask an owner' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('names one owner without a count', SLOW, async () => {
    await messages('heldAskSentOne');

    expect(screen.getByText('The owner has been sent the link to Plan and billing.')).toBeDefined();
  });

  it('tells the sender what waits under the message just sent', SLOW, async () => {
    await messages('heldSent');

    expect(
      screen.getByText('3 WhatsApp messages are waiting for credits. The emails were sent.'),
    ).toBeDefined();
    fireEvent.click(
      screen.getByRole('button', { name: 'Waiting for credits, SMS · 2, WhatsApp · 4' }),
    );
    expect(names()).toHaveLength(6);
  });

  it('shows the one form after a send', SLOW, async () => {
    await messages('heldSentOne');

    expect(
      screen.getByText('1 WhatsApp message is waiting for credits. The email was sent.'),
    ).toBeDefined();
  });

  it(
    'shows SMS then WhatsApp, the email sentence once, after a send that held both',
    SLOW,
    async () => {
      await messages('heldSentBothOne');

      const sms = screen.getByText('1 SMS message is waiting for credits.');
      const whatsApp = screen.getByText(
        '1 WhatsApp message is waiting for credits. The emails were sent.',
      );

      expect(sms.compareDocumentPosition(whatsApp) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    },
  );

  it('keeps Waiting for credits beside Automatic messages, both ways', SLOW, async () => {
    const router = await messages('heldList');

    fireEvent.click(screen.getByRole('link', { name: /^Automatic messages/ }));
    await screen.findByRole('region', { name: 'Automatic messages' }, WAIT);
    expect(router.state.location.pathname).toBe(`${AT}/automatic`);
    expect(router.state.location.search).toBe('?state=heldList');

    fireEvent.click(screen.getByRole('button', { name: /^Waiting for credits/ }));
    await screen.findByRole('heading', { level: 2, name: 'Waiting for credits' }, WAIT);
    expect(router.state.location.pathname).toBe(AT);
    expect(router.state.location.search).toBe('?state=heldList');
    expect(names()).toEqual(HELD.map((one) => one.name));
  });

  it('shows no Waiting for credits when nothing waits', SLOW, async () => {
    await messages('heldNone');

    expect(screen.queryByRole('button', { name: /^Waiting for credits/ })).toBeNull();
    expect(screen.queryByRole('list', { name: 'Waiting for credits' })).toBeNull();
  });
});
