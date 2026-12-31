import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { tokens } from '../theme/tokens.ts';

const native = vi.hoisted(() => ({
  os: 'android',
  reader: false as boolean | null,
  typedIn: null as unknown,
}));

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return native.os;
    },
  },
  Keyboard: { isVisible: () => false, addListener: () => ({ remove: () => {} }) },
  TextInput: { State: { currentlyFocusedInput: () => native.typedIn } },
  codegenNativeCommands: () => ({}),
}));
vi.mock('./screenReaderNow.ts', () => ({ screenReaderNow: () => native.reader }));

const { focusAboveTabs } = await import('./focusAboveTabs.ts');

const SCROLL_HEIGHT = 360;
const BAR = 88;

/** Tab lands on a control `contentY` down the page, with the scroll at `offset`. */
function tabTo(contentY: number, { offset = 0, bar = BAR, band = 0, height = 44 } = {}) {
  const scrollTo = vi.fn();
  const content = {};
  const target = {
    measureLayout: (_in: unknown, done: (x: number, y: number, w: number, h: number) => void) =>
      done(0, contentY, 200, height),
  };
  const handler = focusAboveTabs({
    ref: {
      current: {
        getInnerViewRef: () => content,
        getNativeScrollRef: () => ({
          measureInWindow: (done: (x: number, y: number, w: number, h: number) => void) =>
            done(0, 0, 800, SCROLL_HEIGHT),
        }),
        scrollTo,
      },
    },
    offset: { current: offset },
    origin: { current: 0 },
    topInset: band,
    bottomInset: bar,
  } as never);

  return { scrollTo, target, focus: () => handler?.({ target } as never) };
}

beforeEach(() => {
  native.os = 'android';
  native.reader = false;
  native.typedIn = null;
});

describe("a control Tab reaches rests above the phone's tab bar (sc-223541)", () => {
  it('scrolls one behind the bar clear of it', () => {
    const { focus, scrollTo } = tabTo(300);
    focus();

    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({
      y: 300 + 44 + tokens.spaceLg - (SCROLL_HEIGHT - BAR),
      animated: false,
    });
  });

  it('leaves one already in sight where it is', () => {
    const { focus, scrollTo } = tabTo(120);
    focus();

    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('brings one above the sight down below the offline band', () => {
    const { focus, scrollTo } = tabTo(200, { offset: 190, band: 40 });
    focus();

    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({
      y: 200 - tokens.spaceLg - 40,
      animated: false,
    });
  });

  it('leaves a field being typed in to the lift above the keys', () => {
    const { focus, scrollTo, target } = tabTo(300);
    native.typedIn = target;
    focus();

    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('makes no scroll under TalkBack', () => {
    native.reader = true;
    const { focus, scrollTo } = tabTo(300);
    focus();

    expect(scrollTo).not.toHaveBeenCalled();
  });

  it.each([
    ['with no bar over the scroll', 'android', 0],
    ['on iOS', 'ios', BAR],
  ])('listens for nothing %s', (_, os, bottomInset) => {
    native.os = os;

    expect(focusAboveTabs({ bottomInset } as never)).toBeUndefined();
  });

  it('is what every scroll column listens with, inside its two bars', () => {
    const screen = readFileSync(join('src', 'components', 'Screen.tsx'), 'utf8');

    expect(screen).toMatch(
      /onFocus: focusAboveTabs\(\{\s*\.\.\.screenScroll,\s*topInset: bandInset,\s*bottomInset: underTabs,?\s*\}\)/u,
    );
  });
});
