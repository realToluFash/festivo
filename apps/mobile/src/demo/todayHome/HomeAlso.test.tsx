// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HomeAlso } from './HomeAlso.tsx';
import { alsoLiveOf } from './todayHomeRules.ts';
import { type Language, speechIn } from './todayHomeSpeech.ts';
import { STATES, type StateName } from './todayHomeStates.ts';

interface Drawn {
  children?: ReactNode;
  testID?: string;
  accessibilityLabel?: string;
  onPress?: () => void;
  onTextLayout?: (event: { nativeEvent: { lines: object[] } }) => void;
}

const phone = vi.hoisted(() => ({
  width: 375,
  big: false,
  lines: {} as Record<string, (count: number) => void>,
}));

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: Drawn) => <div>{children}</div>,
  useWindowDimensions: () => ({ width: phone.width, fontScale: 1 }),
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  Words: ({ children, onTextLayout }: Drawn) => {
    phone.lines[String(children)] = (count) =>
      onTextLayout?.({ nativeEvent: { lines: Array.from({ length: count }, () => ({})) } });

    return <b>{children}</b>;
  },
  useMarkSize: (size: number) => size,
  useStacked: () => phone.big,
}));
vi.mock('../pressedRow.tsx', () => ({
  Pressable: ({ children, accessibilityLabel, onPress }: Drawn) => (
    <button aria-label={accessibilityLabel} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock('../WholeLine.tsx', () => ({ Wording: ({ children }: Drawn) => <b>{children}</b> }));
vi.mock('./HomeParts.tsx', () => ({ EventMark: () => <i />, unheard: {} }));

const pressed = vi.fn();
const box = document.createElement('div');
let root: Root;

const row = () => box.querySelector('button')!;
const words = () => [...row().querySelectorAll('b')].map((word) => word.textContent);
/** The line the row's words are in, and what stands under it. */
const standsUnder = () => row().children.length > 1;
const wraps = (line: string, count: number) => act(() => phone.lines[line]?.(count));
const draw = (state: StateName, language: Language = 'en') => {
  const { at, events } = STATES[state];
  const others = alsoLiveOf(events, new Date(at));
  act(() =>
    root.render(<HomeAlso others={others} speech={speechIn(language)} onPress={pressed} />),
  );
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(phone, { width: 375, big: false, lines: {} });
  pressed.mockClear();
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('what else is live, over Now on a phone (sc-203809)', () => {
  it('names one other event with its mark, and is heard whole', () => {
    draw('twoLive');
    expect(words()).toEqual(['Also live', 'Ire Events open evening', 'Your events']);
    expect(row().querySelector('i')).not.toBeNull();
    expect(row().getAttribute('aria-label')).toBe(
      'Also live: Ire Events open evening. Go to Your events.',
    );
    act(() => row().click());
    expect(pressed).toHaveBeenCalledOnce();
  });

  it('counts two others without a name or a mark', () => {
    draw('threeLive');
    expect(words()).toEqual(['2 more live events', 'Your events']);
    expect(row().querySelector('i')).toBeNull();
    expect(row().getAttribute('aria-label')).toBe('2 other events are live. Go to Your events.');
  });

  it('keeps Your events beside a name of two lines, and puts it under one that needs three', () => {
    const { name } = alsoLiveOf(STATES.twoLiveLong.events, new Date(STATES.twoLiveLong.at))[0]!;
    draw('twoLiveLong');
    wraps(name, 2);
    expect(standsUnder()).toBe(false);
    wraps(name, 3);
    expect(standsUnder()).toBe(true);
    expect(words()).toContain(name);
  });

  it('puts it under where the small line over the name would wrap', () => {
    draw('twoLive', 'pt');
    wraps('Também a decorrer', 1);
    expect(standsUnder()).toBe(false);
    wraps('Também a decorrer', 2);
    expect(standsUnder()).toBe(true);
  });

  it('is measured again in another width, and is under from the first accessibility size', () => {
    draw('twoLive');
    wraps('Ire Events open evening', 3);
    expect(standsUnder()).toBe(true);
    phone.width = 430;
    draw('twoLive');
    expect(standsUnder()).toBe(false);
    phone.big = true;
    draw('twoLive');
    expect(standsUnder()).toBe(true);
  });
});
