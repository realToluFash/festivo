import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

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
const { WINDOW_OVER } = await import('./viewsOut.ts');

const SCROLL_HEIGHT = 360;
const BAR = 88;

interface Node {
  tagName: string;
  parentElement: Node | null;
}

/** The innermost of `tags`, each drawn inside the one before it, the first inside `outer`. */
const nested = (outer: Node | null, tags: string[]) =>
  tags.reduce<Node | null>((parentElement, tagName) => ({ tagName, parentElement }), outer);

interface Tabbed {
  offset?: number;
  bar?: number;
  band?: number;
  height?: number;
  /** What the page draws around the control, outermost first. */
  within?: string[];
  /** What the page itself is drawn in. */
  around?: string[];
}

/** Tab lands on a control `contentY` down its window, the page's unless `within` holds a modal, with the scroll at `offset`. */
function tabTo(
  contentY: number,
  { offset = 0, bar = BAR, band = 0, height = 44, within = ['RN:View'], around = [] }: Tabbed = {},
) {
  const scrollTo = vi.fn();
  const content: Node = { tagName: 'RN:View', parentElement: nested(null, around) };
  const target = {
    tagName: 'RN:View',
    parentElement: nested(content, within),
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

  it.each([
    ["the menu's full-window close button, above the page's offset", 0, 400],
    ['a row low in the window', 300, 0],
  ])('makes no scroll of the page under a pop-up it draws, for %s', (_, windowY, offset) => {
    const { focus, scrollTo } = tabTo(windowY, {
      offset,
      within: ['RN:View', WINDOW_OVER, 'RN:View'],
    });
    focus();

    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('still scrolls a page that is itself inside a modal', () => {
    const { focus, scrollTo } = tabTo(300, { around: [WINDOW_OVER, 'RN:View'] });
    focus();

    expect(scrollTo).toHaveBeenCalledOnce();
  });

  it("knows a modal by React Native's own name for it", () => {
    const native = dirname(createRequire(import.meta.url).resolve('react-native/package.json'));
    const source = (path: string) =>
      readFileSync(join(native, 'ReactCommon/react/renderer', path), 'utf8');

    expect(source('components/modal/ModalHostViewShadowNode.cpp')).toContain(
      `ModalHostViewComponentName[] = "${WINDOW_OVER.replace('RN:', '')}"`,
    );
    expect(source('dom/DOM.cpp')).toContain('canonicalComponentName.insert(0, "RN:")');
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
