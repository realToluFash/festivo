// @vitest-environment jsdom
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type Messages, reduce, startOf } from './MessagesModel.ts';
import { W } from './MessagesWords.ts';
import {
  SLOW_CLOSED_SECONDS,
  SLOW_OPEN_SECONDS,
  type SlowCountdownState,
} from './SlowCountdown.ts';
import { foundSaid } from './UnsureSendSaid.ts';
import { useUnsureSend } from './useUnsureSend.ts';

const heard = vi.hoisted(() => ({
  readOut: vi.fn<(words: string) => undefined>(),
  sayThenMove: vi.fn<(words: string, move: () => void) => undefined>(),
  focus: vi.fn<(on: unknown) => void>(),
}));

vi.mock('../../components/ReadOut.tsx', () => ({
  readOut: heard.readOut,
  sayThenMove: heard.sayThenMove,
  moveThenSay: vi.fn(),
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: heard.focus }));

const heading = { current: { focus: () => undefined } } as unknown as Parameters<
  typeof useUnsureSend
>[0]['headRef'];
const refs = { current: {} };
let host: HTMLElement;
let root: Root;

function Said({ m }: { m: Messages }) {
  useUnsureSend({
    draft: m.draft,
    locale: 'en-US',
    message: m.thread?.id ?? null,
    open: m.open,
    forbidden: false,
    refs,
    headRef: heading,
  });

  return null;
}

const show = (m: Messages) => {
  act(() => root.render(<Said m={m} />));

  return m;
};

const press = (state: SlowCountdownState) =>
  show(reduce(show(startOf(state, true)), { type: 'confirm' }));

function wait(from: Messages, seconds: number): Messages {
  let m = from;
  for (let second = 0; second < seconds; second += 1) m = show(reduce(m, { type: 'tick' }));

  return m;
}

const words = () => heard.readOut.mock.calls.map(([said]) => said);

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe('what a screen reader hears while a Send waits (sc-224837)', () => {
  it('says once that the Send waits, as the wait starts', () => {
    const m = press('slowSendSent');
    expect(words()).toEqual([W.sendWaiting]);

    wait(m, SLOW_CLOSED_SECONDS - 1);
    expect(words()).toEqual([W.sendWaiting]);
    expect(heard.sayThenMove).not.toHaveBeenCalled();
  });

  it.each([
    ['slowSendSending', 'sending'],
    ['slowSendSent', 'sent'],
  ] as const)('%s: says what it opened on, then moves to the heading', (state, step) => {
    const m = wait(press(state), SLOW_CLOSED_SECONDS);

    expect(m.draft?.step).toBe(step);
    expect(heard.sayThenMove).toHaveBeenCalledTimes(1);
    const [said, move] = heard.sayThenMove.mock.calls[0] ?? [];
    expect(said).toBe(m.draft == null ? null : foundSaid(m.draft, 'en-US'));
    expect(heard.focus).not.toHaveBeenCalled();
    move?.();
    expect(heard.focus).toHaveBeenCalledWith(heading.current);
  });

  it('leaves a countdown to say itself', () => {
    const m = wait(press('slowSend'), SLOW_OPEN_SECONDS);

    expect(m.draft?.step).toBe('countdown');
    expect(words()).toEqual([W.sendWaiting]);
    expect(heard.sayThenMove).not.toHaveBeenCalled();
  });
});
