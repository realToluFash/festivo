import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { cssRule, stylesheet } from '../test-styles.ts';
import { resetSample } from './events.ts';
import {
  MESSAGES_PAGES,
  TICKS,
  changed,
  flyingOf,
  resendOf,
  resetInbox,
  seedOf,
} from './messages.ts';
import { SHORT_WINDOW_GROUP, SHORT_WINDOW_STATES } from './messagesShortWindow.ts';
import { GROUPS } from './messagesTo.ts';

const tested = config();
const WAIT = { timeout: 8000 };
const PANE_BOTTOM = 454;
const BELOW = 40;

async function messages(state: string) {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: [`/demo/events/evt-wed-4/messages?state=${state}`],
      })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
}

const check = () => screen.getByRole('alertdialog');
const button = (name: string) => within(check()).getByRole('button', { name });
const receipt = () => document.querySelector('.mg-receipt-words')?.textContent;
const pane = () => check().closest<HTMLElement>('.mg-stream')!;

describe('A resend check in a short window (sc-207881)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('has one guest to resend to, by email, with a text waiting for credits', () => {
    const open = seedOf('shortResendCheck');
    const sent = changed(open, { kind: 'resent', thread: 'new', ticks: TICKS });

    expect(resendOf(open, 'new', TICKS, GROUPS)).toMatchObject({
      waiting: 1,
      count: 1,
      inProgress: 3,
      unconfirmed: 1,
      still: 0,
      texts: 1,
    });
    expect(resendOf(open, 'new', { ...TICKS, sms: false }, GROUPS)).toMatchObject({ count: 1 });
    expect(flyingOf(sent)).toEqual([{ at: 'new', ids: ['yuki'] }]);
  });

  it('opens from Who it reached and sends once, to that guest', async () => {
    await messages('shortResendWho');

    expect(screen.getByRole('heading', { level: 2, name: 'Reached 92 of 96' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Resend to the 1 not reached' }));

    expect(within(check()).getByText('Sending to 1 person cannot be undone.')).toBeTruthy();

    fireEvent.click(button('Send to 1 person'));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    await waitFor(() => expect(receipt()).toMatch(/^Reached 93 of 96/u), WAIT);
  });

  it('keeps the check in the part that scrolls, with room there for a whole focus ring', async () => {
    const sheet = stylesheet(import.meta.dirname, 'messages.css');

    await messages('shortResendCheck');

    expect(pane()).not.toBeNull();
    expect(cssRule('.mg-stream', sheet.slice(sheet.indexOf('.mg-stream {')))).toContain(
      'overflow-y: auto;',
    );
    expect(
      cssRule(':is(.mg-stream, .mg-compose-body, .mg-reached-body):has(.mg-check)', sheet),
    ).toContain('scroll-padding-block: var(--spaceLg);');
  });

  it.each([
    ['shortResendEdge', 'Add credits', 'Send to 1 person'],
    ['shortResendEdgeBack', 'Send to 1 person', 'Add credits'],
  ])('%s puts the focus on %s, with %s 2 px inside the edge', async (state, from, target) => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const bottom = this.textContent === target ? PANE_BOTTOM + BELOW : PANE_BOTTOM;

      return new DOMRect(0, 0, 100, bottom);
    });
    await messages(state);

    expect(document.activeElement).toBe(button(from));
    await waitFor(() => expect(pane().scrollTop).toBe(BELOW + 2));
  });

  it('does not move the check again once it is opened by hand', async () => {
    await messages('shortResendEdge');
    fireEvent.click(button('Change it'));
    fireEvent.click(screen.getByRole('button', { name: 'Resend to the 1 not reached' }));
    await act(async () => {});

    expect(document.activeElement).not.toBe(button('Add credits'));
  });

  it('links its states from the demo home once', () => {
    const page = MESSAGES_PAGES.find((one) => one.name === SHORT_WINDOW_GROUP);

    expect(page?.states.map((one) => one.to.split('state=')[1])).toEqual(
      SHORT_WINDOW_STATES.map((one) => one.key),
    );
  });
});
