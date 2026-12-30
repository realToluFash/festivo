// @vitest-environment jsdom
import { type ReactNode, type Ref, act, useImperativeHandle, useState } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { speechIn } from './calendarSpeech.ts';
import { type StateName, startOf } from './calendarStates.ts';
import { CalendarSubscribe, feedOf } from './CalendarSubscribe.tsx';

const said = vi.hoisted(() => [] as string[]);
const copied = vi.hoisted(() => [] as string[]);
const shown = vi.hoisted(() => [] as (string | null | undefined)[]);

vi.mock('expo-clipboard', () => ({
  setStringAsync: async (words: string) => {
    copied.push(words);
  },
}));
vi.mock('react-native', () => ({
  AppState: {},
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children, ref }: { children: ReactNode; ref?: Ref<HTMLDivElement> }) => (
    <div ref={ref}>{children}</div>
  ),
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({
  useReadOut: (words: string | null) => {
    if (words != null && said.at(-1) !== words) said.push(words);
  },
}));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  Notice: ({ words, testID }: { words: string; testID: string }) => (
    <p data-testid={testID}>{words}</p>
  ),
  PillButton: ({
    label,
    off,
    onPress,
    testID,
  }: {
    label: string;
    off?: boolean;
    onPress: () => void;
    testID: string;
  }) => (
    <button type="button" data-testid={testID} disabled={off} onClick={onPress}>
      {label}
    </button>
  ),
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  AtFirstLine: () => null,
  Words: ({ children, testID }: { children: ReactNode; testID?: string }) => (
    <span data-testid={testID}>{children}</span>
  ),
  useMarkSize: (size: number) => size,
  useStacked: () => false,
}));
vi.mock('./CalendarLayer.tsx', () => ({
  CalendarLayer: function Layer({
    title,
    said: whole,
    onClose,
    children,
    ref,
  }: {
    title: string;
    said: string;
    onClose: () => void;
    children: ReactNode;
    ref: Ref<unknown>;
  }) {
    useImperativeHandle(ref, () => ({
      toTop: () => undefined,
      show: (node: HTMLElement | null) => shown.push(node?.textContent),
    }));

    return (
      <section aria-label={whole}>
        <h2>{title}</h2>
        <button type="button" data-testid="close" onClick={onClose} />
        {children}
      </section>
    );
  },
}));

const speech = speechIn('en');
const box = document.createElement('div');
const closed = vi.fn();
const appOpened = vi.fn();
let root: Root;

function Page({ state }: { state: StateName }) {
  const { subscribe, link } = startOf(state);
  const [feed, setFeed] = useState(() => feedOf(link, subscribe));

  return (
    <CalendarSubscribe
      phone
      upright
      organisation="Ire Events"
      speech={speech}
      at={subscribe ?? 'open'}
      refuses={subscribe === 'refused' ? 'copy' : subscribe === 'noApp' ? 'app' : null}
      feed={feed}
      onFeed={(change) => setFeed((was) => ({ ...was, ...change }))}
      onAppOpened={appOpened}
      onClose={closed}
    />
  );
}

const open = (state: StateName) => act(() => root.render(<Page state={state} />));
const at = (id: string) => box.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const press = (id: string) =>
  act(async () => {
    at(id)?.click();
  });
const after = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const link = () => at('calendar.feed.url')?.textContent;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  root = createRoot(box);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  said.length = 0;
  copied.length = 0;
  shown.length = 0;
});

it('says the link is private over the two ways to use it, and that Show does not change it', () => {
  open('subscribe');
  const words = box.textContent;
  const places = ['Keep this link to yourself.', 'Show changes this page only.', 'Copy link'].map(
    (part) => words.indexOf(part),
  );
  expect(places.every((place) => place > 0)).toBe(true);
  expect(places).toEqual([...places].sort((a, b) => a - b));
  expect(box.querySelector('h2')?.textContent).toBe('Subscribe');
  expect(box.querySelector('section')?.ariaLabel).toBe('Subscribe in your calendar app');
});

describe('Copy link', () => {
  it('copies the link and says so', async () => {
    open('subscribe');
    await press('calendar.feed.copy');
    expect(copied).toEqual([link()]);
    expect(at('calendar.feed.copy')?.textContent).toBe('Copied');
    expect(said).toEqual(['Link copied.']);
  });

  it('says how to copy it by hand where it is refused', async () => {
    open('subscribeRefused');
    await press('calendar.feed.copy');
    expect(copied).toEqual([]);
    expect(at('calendar.feed.refused')?.textContent).toMatch(/^Could not copy here\./u);
    expect(at('calendar.feed.copy')?.textContent).toBe('Copy link');
  });
});

describe('Open in calendar app', () => {
  it('leaves for the app', async () => {
    open('subscribe');
    await press('calendar.feed.openInApp');
    expect(appOpened).toHaveBeenCalledOnce();
  });

  it('says so where no app takes the link', async () => {
    open('subscribeNoApp');
    await press('calendar.feed.openInApp');
    expect(appOpened).not.toHaveBeenCalled();
    expect(at('calendar.feed.noApp')?.textContent).toMatch(/^No calendar app opened the link\./u);
  });
});

describe('Reset link', () => {
  it('asks first, holds the sheet while it is made, and gives a new link', async () => {
    open('subscribe');
    const before = link();
    await press('calendar.feed.reset');
    expect(box.querySelector('h2')?.textContent).toBe('Reset your link?');
    await press('calendar.feed.resetNow');
    await press('close');
    expect(closed).not.toHaveBeenCalled();
    after(900);
    expect(at('calendar.feed.renewed')?.textContent).toMatch(/^New link made\./u);
    expect(link()).not.toBe(before);
    await press('close');
    expect(closed).toHaveBeenCalledOnce();
  });

  it('keeps the link where the reader would rather', async () => {
    open('resetLink');
    await press('calendar.feed.keep');
    expect(said).toEqual(['Link unchanged.']);
    expect(link()).toMatch(/pV3kQ8s/u);
  });

  it('tries again after one that did not go through', async () => {
    open('resetFailed');
    expect(at('calendar.feed.notReset')).not.toBeNull();
    await press('calendar.feed.resetNow');
    expect(at('calendar.feed.notReset')).toBeNull();
    after(900);
    expect(at('calendar.feed.renewed')).not.toBeNull();
  });
});

it('brings what a press is answered with into sight, and nothing that was already there', async () => {
  open('subscribeRefused');
  expect(shown).toEqual([]);
  await press('calendar.feed.copy');
  await press('calendar.feed.copy');
  await press('calendar.feed.reset');
  await press('calendar.feed.resetNow');
  after(900);
  expect(shown.map((words) => words?.slice(0, 14))).toEqual([
    'Could not copy',
    'Could not copy',
    'New link made.',
  ]);
});

describe('the link itself', () => {
  it('waits, with what it carries already told', () => {
    open('subscribeLoading');
    expect(box.textContent).toContain('Getting your link…');
    expect(box.textContent).toContain('Record details left out');
    expect(link()).toBeUndefined();
    after(8000);
    expect(link()).toMatch(/\.ics$/u);
  });

  it('is read again after it did not load', async () => {
    open('subscribeUnreadable');
    expect(at('calendar.feed.copy')).toBeNull();
    await press('calendar.feed.retry');
    expect(at('calendar.feed.unreadable')).toBeNull();
    after(900);
    expect(link()).toMatch(/\.ics$/u);
  });
});
