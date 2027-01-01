// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ANSWER_SECONDS, type Draft, type Messages, reduce, startOf } from './MessagesModel.ts';
import { LOOK_SECONDS, unsureLine } from './UnsureSend.ts';
import { foundSaid } from './UnsureSendSaid.ts';
import { useBesideSaid } from './UnsureStatus.tsx';

const heard = vi.hoisted(() => ({
  readOut: vi.fn<(words: string) => undefined>(),
  sayThenMove: vi.fn<(words: string, move: () => void) => undefined>(),
  focus: vi.fn<(on: unknown) => void>(),
}));

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: () => null,
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/Text.tsx', () => ({ Text: () => null }));
vi.mock('../../components/messages/BigButton.tsx', () => ({ BigButton: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({
  readOut: heard.readOut,
  sayThenMove: heard.sayThenMove,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: heard.focus }));

const INDEX = 1;
const MOVED_MS = 350;
const refs = {
  cancel: { current: 'Cancel' },
  retry: { current: 'Try again' },
  head: { current: 'the title' },
} as unknown as Parameters<typeof useBesideSaid>[0]['refs'];
let host: HTMLElement;
let root: Root;

function Said({ draft, beside }: { draft: Draft; beside: boolean }) {
  useBesideSaid({ draft, beside, locale: 'en-US', refs });

  return null;
}

function bubbleOf(m: Messages): Draft {
  const one = m.thread?.earlier[INDEX];
  if (one == null) throw new Error('no bubble beside the box');

  return one;
}

function show(m: Messages, beside = true): Messages {
  act(() => root.render(<Said draft={bubbleOf(m)} beside={beside} />));

  return m;
}

function wait(from: Messages, seconds: number, see: (m: Messages) => Messages): Messages {
  let m = from;
  for (let second = 0; second < seconds; second += 1) m = see(reduce(m, { type: 'tick' }));

  return m;
}

type Finds = 'nothing' | 'countdown' | 'refused' | 'sent' | 'nobody';

function unconfirmed(finds: Finds): Messages {
  const m = wait(startOf('followUnsureBeside', false), ANSWER_SECONDS + 1, (now) => now);
  if (m.thread == null) throw new Error('no thread');
  const earlier = m.thread.earlier.map((one, at) =>
    at === INDEX && one.unsure != null
      ? { ...one, unsure: { ...one.unsure, finds } as never }
      : one,
  );

  return { ...m, thread: { ...m.thread, earlier } };
}

const press = (m: Messages, beside = true) =>
  show(reduce(m, { type: 'checkEarlier', index: INDEX }), beside);
const words = () => heard.readOut.mock.calls.map(([said]) => said);

function lineOf(m: Messages): string {
  const { unsure } = bubbleOf(m);
  if (unsure == null) throw new Error('not unconfirmed');

  return unsureLine(unsure);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('what a screen reader hears from the follow-up beside the box (sc-221370)', () => {
  it('says its status as it appears, each lookup once and that it still cannot tell, with the focus left on Check status', () => {
    const lost = show(unconfirmed('nothing'));
    expect(words()).toEqual([lineOf(lost)]);

    const looking = press(lost);
    expect(words()).toEqual([lineOf(lost), lineOf(looking)]);

    const still = wait(looking, LOOK_SECONDS, show);
    expect(words()).toEqual([lineOf(lost), lineOf(looking), lineOf(still)]);
    expect(lineOf(still)).not.toBe(lineOf(looking));

    press(still);
    expect(words()).toHaveLength(4);
    vi.runAllTimers();
    expect(heard.focus).not.toHaveBeenCalled();
    expect(heard.sayThenMove).not.toHaveBeenCalled();
  });

  it('says the countdown it found, then moves to Cancel', () => {
    const lost = show(unconfirmed('countdown'));
    const looking = press(lost);
    const found = wait(looking, LOOK_SECONDS, show);

    expect(bubbleOf(found).step).toBe('countdown');
    expect(words()).toEqual([lineOf(lost), lineOf(looking), foundSaid(bubbleOf(found), 'en-US')]);
    vi.advanceTimersByTime(MOVED_MS);
    expect(heard.focus.mock.calls).toEqual([['Cancel']]);
  });

  it('moves to Try again once it was never accepted', () => {
    const found = wait(press(show(unconfirmed('refused'))), LOOK_SECONDS, show);

    expect(bubbleOf(found).step).toBe('failed');
    vi.advanceTimersByTime(MOVED_MS);
    expect(heard.focus.mock.calls).toEqual([['Try again']]);
  });

  it.each(['sent', 'nobody'] as const)('%s: says it once, then moves to the title', (finds) => {
    const found = wait(press(show(unconfirmed(finds))), LOOK_SECONDS, show);

    expect(heard.sayThenMove).toHaveBeenCalledTimes(1);
    const [said, move] = heard.sayThenMove.mock.calls[0] ?? [];
    expect(said).toBe(foundSaid(bubbleOf(found), 'en-US'));
    expect(heard.focus).not.toHaveBeenCalled();
    move?.();
    expect(heard.focus.mock.calls).toEqual([['the title']]);
  });

  it('leaves the message in the box to say itself', () => {
    const unheard = (m: Messages) => show(m, false);
    wait(press(unheard(unconfirmed('sent')), false), LOOK_SECONDS, unheard);

    expect(heard.readOut).not.toHaveBeenCalled();
    expect(heard.sayThenMove).not.toHaveBeenCalled();
  });
});

describe('the bubble uses it', () => {
  it('for each message beside the box, with its own Cancel and Try again and the title', () => {
    const source = readFileSync(
      join('src', 'demo', 'messages', 'Conversation.tsx'),
      'utf8',
    ).replace(/\s+/gu, ' ');
    const bubble = source.slice(source.indexOf('function SentMessage('));

    expect(bubble).toContain(
      'useBesideSaid({ draft, beside: !last && index != null, locale: talk.locale, refs: { cancel: cancelRef, retry: retryRef, head: talk.headRef }, });',
    );
  });
});
