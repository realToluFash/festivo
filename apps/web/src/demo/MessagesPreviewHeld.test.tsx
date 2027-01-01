import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { resetInbox } from './messages.ts';
import { COUNTING_MS } from './messagesCount.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const LET_THROUGH = { name: 'Let it through' };

const inset = () => document.querySelector<HTMLElement>('.mgi-inset')!;
const subject = () => inset().querySelector('.mgi-subject');
const note = () => document.querySelector<HTMLTextAreaElement>('[data-focus="body"]')!;
const channel = (name: string) =>
  within(screen.getByRole('alertdialog')).getByRole('checkbox', { name });
const letThrough = () => fireEvent.click(screen.getByRole('button', LET_THROUGH));

async function openCheck(): Promise<void> {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: ['/demo/events/evt-wed-4/messages?state=invitePreviewHeld'],
      })}
    />,
  );
  await waitFor(() => expect(inset()).not.toBeNull(), WAIT);
  expect(screen.queryByRole('button', LET_THROUGH)).toBeNull();
  fireEvent.change(note(), { target: { value: 'Parking is behind the hall.' } });
  fireEvent.keyDown(note(), { key: 'Enter', ctrlKey: true });
  await screen.findByRole('alertdialog', {}, WAIT);
  await waitFor(
    () => expect(document.activeElement?.getAttribute('data-focus')).toBe('check'),
    WAIT,
  );
}

async function pickTo(name: RegExp): Promise<void> {
  if (screen.queryByRole('radio', { name }) == null)
    fireEvent.click(document.querySelector('[data-focus="to-chip"]')!);
  fireEvent.click(screen.getByRole('radio', { name }));
  await act(() => vi.advanceTimersByTimeAsync(COUNTING_MS + 50));
}

describe('An invitation’s preview that loads after its send check opens (sc-207882)', () => {
  const scrolled = vi.fn<(on: Element, how: unknown) => void>();
  const own = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
    Element.prototype.scrollIntoView = function (how) {
      scrolled(this, how);
    };
  });

  afterEach(() => {
    cleanup();
    if (own == null) Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    else Object.defineProperty(Element.prototype, 'scrollIntoView', own);
    scrolled.mockReset();
    vi.useRealTimers();
    __setConfig(tested);
  });

  it('opens the check while the preview is still held back', SLOW, async () => {
    await openCheck();

    expect(inset().getAttribute('aria-busy')).toBe('true');
    expect(subject()).toBeNull();
    expect(
      screen.getByRole('button', { name: /^Send to \d+ people$/u }).getAttribute('aria-disabled'),
    ).toBe('false');
  });

  it.each(['SMS', 'Email'])('keeps %s focused and in view for each preview', SLOW, async (name) => {
    await openCheck();

    for (const to of [null, /^Hasn’t replied\s*25/u, /^Coming\s*96/u]) {
      if (to != null) await pickTo(to);
      expect(subject()).toBeNull();
      channel(name).focus();
      scrolled.mockClear();
      letThrough();

      expect(subject()).not.toBeNull();
      expect(document.activeElement).toBe(channel(name));
      expect(scrolled.mock.calls).toEqual([[channel(name), { block: 'nearest' }]]);
    }
  });

  it('keeps To, the note and the channels as they were', SLOW, async () => {
    await openCheck();
    fireEvent.click(channel('SMS'));
    await act(() => vi.advanceTimersByTimeAsync(COUNTING_MS + 50));

    const kept = () => [
      document.querySelector('[data-focus="to-chip"]')?.textContent,
      note().value,
      channel('SMS').getAttribute('aria-checked'),
      channel('Email').getAttribute('aria-checked'),
    ];
    const before = kept();

    letThrough();
    expect(subject()).not.toBeNull();
    expect(kept()).toEqual(before);
    expect(before.slice(1)).toEqual(['Parking is behind the hall.', 'false', 'true']);
  });

  it('leaves the page where it is when nothing in the check has the focus', SLOW, async () => {
    await openCheck();
    note().focus();
    scrolled.mockClear();
    letThrough();

    expect(subject()).not.toBeNull();
    expect(scrolled).not.toHaveBeenCalled();
  });

  it(
    'gives the focus to the check when the switch is pressed from the keyboard',
    SLOW,
    async () => {
      await openCheck();
      screen.getByRole('button', LET_THROUGH).focus();
      letThrough();

      await waitFor(
        () => expect(document.activeElement?.getAttribute('data-focus')).toBe('check'),
        WAIT,
      );
    },
  );
});
