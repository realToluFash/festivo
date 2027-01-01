// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { type ReactNode, act, useLayoutEffect } from 'react';
import type { LayoutChangeEvent, ScrollViewInstance } from 'react-native';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Held, HoldTop, useHeldStream } from './HoldTop.tsx';

const native = vi.hoisted(() => ({
  layCheck: undefined as ((event: LayoutChangeEvent) => void) | undefined,
}));

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: (props: { children: ReactNode; onLayout: (event: LayoutChangeEvent) => void }) => {
    native.layCheck = props.onLayout;
    return props.children;
  },
}));
vi.mock('../../components/afterMount.ts', () => ({ afterMount: () => () => undefined }));

const scrollTo = vi.fn<(to: { y: number }) => void>();
const scrollToEnd = vi.fn();
const page = { current: { scrollTo, scrollToEnd } as unknown as ScrollViewInstance };
const laid = (y: number, height: number) =>
  ({ nativeEvent: { layout: { x: 0, y, width: 390, height } } }) as LayoutChangeEvent;

const PAGE = 797;
const BAR = 130;
const CHECK_TOP = 400;
const BOX = 320;

const place = { current: { streamAt: 0, footAt: 0 } };
let held: ReturnType<typeof useHeldStream>;
let host: HTMLElement;
let root: Root;

function Phone({ atFoot }: { atFoot: boolean }) {
  const made = useHeldStream(page, true, undefined, place);
  useLayoutEffect(() => {
    held = made;
  }, [made]);

  return (
    <HoldTop.Provider value={made.hold}>
      <Held atFoot={atFoot}>check</Held>
    </HoldTop.Provider>
  );
}

function lay(atFoot: boolean, checkHeight: number) {
  act(() => root.render(<Phone atFoot={atFoot} />));
  native.layCheck?.(laid(CHECK_TOP, checkHeight));
  const footAt = BAR + CHECK_TOP + checkHeight;
  held.onLayout(laid(0, PAGE));
  held.onContentSizeChange(390, footAt + BOX);
  place.current = { streamAt: BAR, footAt };
  held.settle();

  return footAt;
}

const restsAt = () => scrollTo.mock.lastCall?.[0].y;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  place.current = { streamAt: 0, footAt: 0 };
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("the phone's check as one page (sc-221370)", () => {
  it("rests an unconfirmed check's foot at the page's foot, with the message box below it", () => {
    const footAt = lay(true, 1200);

    expect(restsAt()).toBe(footAt - PAGE);
    expect(scrollToEnd).not.toHaveBeenCalled();
  });

  it('opens a check not sent yet at its top, past the bar that scrolls with it', () => {
    lay(false, 1200);

    expect(restsAt()).toBe(BAR + CHECK_TOP);
  });

  it('moves from its top to its foot as the Send is given up on', () => {
    lay(false, 1200);
    const footAt = lay(true, 1300);

    expect(restsAt()).toBe(footAt - PAGE);
  });

  it('stays where the host dragged it', () => {
    lay(true, 1200);
    held.keep();
    scrollTo.mockClear();
    held.settle();

    expect(scrollTo).not.toHaveBeenCalled();
  });
});

describe('the phone uses it', () => {
  const screen = readFileSync(
    join('src', 'demo', 'messages', 'MessagesScreen.tsx'),
    'utf8',
  ).replace(/\s+/gu, ' ');

  it.each([
    'const heldPage = useHeldStream(page, checkOnPage, undefined, pageView);',
    'pageView.current.streamAt = event.nativeEvent.layout.y; held.onLayout(event); settleHeldPage();',
    'pageView.current.footAt = event.nativeEvent.layout.y; settleHeldPage();',
  ])('%s', (wired) => {
    expect(screen).toContain(wired);
  });
});
