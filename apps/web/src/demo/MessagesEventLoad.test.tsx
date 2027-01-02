import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { resetInbox } from './messages.ts';
import { EVENT_LOAD_MS, EVENT_LOAD_PAGE, eventAnswerOf, eventLoadOf } from './messagesEventLoad.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/messages';

function open(path: string) {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
}

function bell(): HTMLElement {
  return screen.getByRole('button', { name: /^Notifications/ });
}

async function arrives(): Promise<void> {
  await act(() => vi.advanceTimersByTime(EVENT_LOAD_MS + 50));
}

describe('the event loading at a Messages address', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('answers loading, loaded after Try again, and not available', () => {
    expect(eventAnswerOf('loading', 3)).toBe('loading');
    expect(eventAnswerOf('loads', 0)).toBe('loaded');
    expect(eventAnswerOf('failed', 0)).toBe('failed');
    expect(eventAnswerOf('failed', 1)).toBe('loaded');
    expect(eventAnswerOf('unavailable', 1)).toBe('unavailable');
    expect(eventLoadOf('elsewhere')).toBeNull();
  });

  it(
    'draws Messages’ two panes, the bell at the right pane’s top, and no crumb',
    SLOW,
    async () => {
      open(`${AT}?event=loading`);
      await screen.findByText('Loading the event…', undefined, WAIT);

      expect(screen.getByRole('heading', { level: 1, name: 'Messages' })).toBeDefined();
      expect(screen.getByText('Loading the event…').closest('[role=status]')).not.toBeNull();
      expect(document.querySelector('.ev-page')).toBeNull();
      expect(bell().closest('.mg-pane.is-loading')).not.toBeNull();
      expect(document.querySelectorAll('.mg-pane .mg-bone-bubble')).toHaveLength(4);
      expect(document.querySelectorAll('.mg-loading .mg-bones')).toHaveLength(6);
      expect(screen.queryByText('Loading messages…')).toBeNull();
    },
  );

  it('draws Automatic messages’ heading beside the bell at its address', SLOW, async () => {
    open(`${AT}/automatic?event=loading`);
    await screen.findByText('Loading the event…', undefined, WAIT);

    const row = bell().closest('.mg-bell-row') as HTMLElement;
    expect(
      within(row).getByRole('heading', { level: 2, name: 'Automatic messages' }),
    ).toBeDefined();
  });

  it('keeps the bell in the right pane’s top row once the event arrives', SLOW, async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    open(`${AT}?event=loads`);
    await screen.findByText('Loading the event…', undefined, WAIT);
    expect(bell().closest('.mg-pane > .mg-bell-row, .mg-pane .mg-bell-row')).not.toBeNull();

    await arrives();

    expect(screen.queryByText('Loading the event…')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Messages' })).toBeDefined();
    expect(bell().closest('.mg-pane .mg-bell-row')).not.toBeNull();
  });

  it(
    'shows today’s failure, and Try again draws the two panes while it reloads',
    SLOW,
    async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      open(`${AT}?event=failed`);
      await arrives();

      expect(
        await screen.findByText('The event did not load. Try again in a moment.', undefined, WAIT),
      ).toBeDefined();
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

      expect(screen.getByText('Loading the event…')).toBeDefined();
      expect(bell().closest('.mg-pane.is-loading')).not.toBeNull();
    },
  );

  it('says this event is not available, as today', SLOW, async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    open(`${AT}?event=unavailable`);
    await arrives();

    expect(
      await screen.findByRole('heading', { name: 'This event is not available' }, WAIT),
    ).toBeDefined();
  });

  it(
    'draws the very bones Messages and Automatic messages draw while they load',
    SLOW,
    async () => {
      const bones = (pick: string) =>
        Array.from(document.querySelectorAll(pick), (bone) => bone.outerHTML).join('');
      const drawn = async (path: string, words: string) => {
        open(path);
        await screen.findByText(words, undefined, WAIT);
        const seen = [
          bones('.mg-loading > ul'),
          bones('.mg-pane.is-loading .mg-bone-bubble'),
          bones('.am-card .am-rows'),
        ];
        cleanup();
        return seen;
      };

      const [rows, bubbles] = await drawn(`${AT}?state=loading`, 'Loading messages…');
      const [, , card] = await drawn(`${AT}/automatic?state=loading`, 'Loading automatic messages');
      const [eventRows, eventBubbles] = await drawn(`${AT}?event=loading`, 'Loading the event…');
      const [, , eventCard] = await drawn(`${AT}/automatic?event=loading`, 'Loading the event…');

      expect(rows).not.toBe('');
      expect(bubbles).not.toBe('');
      expect(card).not.toBe('');
      expect(eventRows).toBe(rows);
      expect(eventBubbles).toBe(bubbles);
      expect(eventCard).toBe(card);
    },
  );

  it('links each state from the demo home, at the Messages addresses', () => {
    for (const { to } of EVENT_LOAD_PAGE.states) {
      const url = new URL(to, 'https://demo.test');
      expect(url.pathname.startsWith(AT)).toBe(true);
      expect(eventLoadOf(url.searchParams.get('event'))).not.toBeNull();
    }
  });
});
