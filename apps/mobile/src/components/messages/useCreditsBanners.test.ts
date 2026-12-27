// @vitest-environment jsdom
import type { CreditsWarning } from '@soirely/api-client';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { type CreditsBannersState, useCreditsBanners, wayOf } from './useCreditsBanners.ts';

const REMINDERS: CreditsWarning = {
  id: 'w_1',
  message: 'reminders',
  sendsAt: '2030-11-10T09:00:00+00:00',
  timeZone: 'Africa/Lagos',
  credits: 133,
};

const BEFORE: CreditsWarning = {
  id: 'w_2',
  message: 'beforeYouCome',
  sendsAt: '2030-11-14T09:00:00+00:00',
  timeZone: 'Africa/Lagos',
  credits: 1,
};

/** The screen that holds the hook, which stays mounted while the card loads again and its banners come and go. */
function screen(send: () => Promise<number>) {
  const host = document.createElement('div');
  const root = createRoot(host);
  const focus = vi.fn();
  let state: CreditsBannersState | null = null;
  const Screen = ({
    loaded,
    onScreen,
  }: {
    loaded: readonly CreditsWarning[] | null;
    onScreen: boolean;
  }) => {
    state = useCreditsBanners(loaded, send, focus, onScreen);

    return null;
  };
  const show = (loaded: readonly CreditsWarning[] | null, onScreen = true) =>
    act(() => root.render(createElement(Screen, { loaded, onScreen })));

  return {
    show,
    focus,
    now: (): CreditsBannersState => state ?? expect.fail('not drawn'),
    end: () => act(() => root.unmount()),
  };
}

let open: { end: () => void } | null = null;

afterEach(() => {
  open?.end();
  open = null;
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("The app's credits banners (sc-163882)", () => {
  it('gives whoever manages billing the line that credits cannot be added in the app, and anyone else Ask an owner', () => {
    expect(wayOf(true)).toBe('notInApp');
    expect(wayOf(false)).toBe('askOwner');
  });

  it('sends one ask from the second of two banners, and a banner that arrives later shows it was sent', async () => {
    const send = vi.fn(() => Promise.resolve(2));
    const page = screen(send);
    open = page;
    page.show([REMINDERS, BEFORE]);

    act(() => page.now().onAsk(BEFORE.id));
    act(() => page.now().onAsk(REMINDERS.id));
    await act(() => Promise.resolve());

    expect(send).toHaveBeenCalledTimes(1);
    expect(page.now().ask).toEqual({ now: { now: 'sent', owners: 2 }, pressed: BEFORE.id });
    expect(page.focus).toHaveBeenCalledTimes(1);

    page.show([]);
    page.show([{ ...REMINDERS, id: 'w_3' }]);
    expect(page.now().ask.now.now).toBe('sent');
    expect(page.now().first?.has('w_3')).toBe(false);
    act(() => page.now().onAsk('w_3'));
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('keeps Not sent on the pressed banner, and lets any banner ask again', async () => {
    const send = vi.fn(() => Promise.resolve(0));
    const page = screen(send);
    open = page;
    page.show([REMINDERS, BEFORE]);

    act(() => page.now().onAsk(BEFORE.id));
    await act(() => Promise.resolve());
    expect(page.now().ask).toEqual({ now: { now: 'notSent' }, pressed: BEFORE.id });

    act(() => page.now().onAsk(REMINDERS.id));
    expect(page.now().ask).toEqual({ now: { now: 'sending' }, pressed: REMINDERS.id });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('keeps a cleared banner in its place while it fades out, and the card loading again moves nothing', () => {
    const page = screen(() => Promise.resolve(1));
    open = page;
    page.show(null);
    expect(page.now().shown).toEqual([]);
    page.show([REMINDERS, BEFORE]);
    expect(page.now().first).toEqual(new Set([REMINDERS.id, BEFORE.id]));

    page.show(null);
    expect(page.now().shown.map((one) => one.leaving)).toEqual([false, false]);

    page.show([BEFORE]);
    expect(page.now().shown).toEqual([
      { warning: REMINDERS, leaving: true },
      { warning: BEFORE, leaving: false },
    ]);

    act(() => page.now().onLeft(REMINDERS.id));
    expect(page.now().shown).toEqual([{ warning: BEFORE, leaving: false }]);
  });

  it('uses Automatic messages row order for simultaneous sends, even as one clears', () => {
    const page = screen(() => Promise.resolve(1));
    open = page;
    const before = { ...BEFORE, sendsAt: REMINDERS.sendsAt };
    page.show([before, REMINDERS]);

    expect(page.now().shown.map(({ warning }) => warning.id)).toEqual([REMINDERS.id, before.id]);

    page.show([before]);
    expect(page.now().shown).toEqual([
      { warning: REMINDERS, leaving: true },
      { warning: before, leaving: false },
    ]);
  });

  it('drops a banner that clears while a pushed page covers the stack, so going back draws nothing to fade', () => {
    const page = screen(() => Promise.resolve(1));
    open = page;
    page.show([REMINDERS, BEFORE]);

    page.show([BEFORE], false);
    expect(page.now().shown).toEqual([{ warning: BEFORE, leaving: false }]);

    page.show([BEFORE]);
    expect(page.now().shown).toEqual([{ warning: BEFORE, leaving: false }]);
  });

  it('drops a banner still fading when a pushed page covers the stack', () => {
    const page = screen(() => Promise.resolve(1));
    open = page;
    page.show([REMINDERS, BEFORE]);
    page.show([BEFORE]);
    expect(page.now().shown.map((one) => one.leaving)).toEqual([true, false]);

    page.show([BEFORE], false);
    page.show([BEFORE]);
    expect(page.now().shown).toEqual([{ warning: BEFORE, leaving: false }]);
  });
});
