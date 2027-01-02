// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { type ReactNode, act, useLayoutEffect } from 'react';
import type { LayoutChangeEvent, ScrollViewInstance } from 'react-native';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Held, HoldTop, useHeldStream } from './HoldTop.tsx';
import { useRefusalLeft } from './useRefusalLeft.ts';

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
const KEYS_UP = 450;

const place = { current: { streamAt: 0, footAt: 0 } };
let subject = false;
const subjectFocused = () => subject;
let held: ReturnType<typeof useHeldStream>;
let host: HTMLElement;
let root: Root;

function Phone({ atFoot }: { atFoot: boolean }) {
  const made = useHeldStream(page, true, undefined, place, subjectFocused);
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
  subject = false;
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

  it('keeps the message box above the keys as they come up and as lines are typed', () => {
    const footAt = lay(false, 400);
    held.keep();
    held.onFootFocus();
    held.onLayout(laid(0, KEYS_UP));
    expect(restsAt()).toBe(footAt + BOX - KEYS_UP);

    held.onContentSizeChange(390, footAt + BOX + 40);
    expect(restsAt()).toBe(footAt + BOX + 40 - KEYS_UP);
  });

  it('shows the Subject being written in when the box is taller than the page', () => {
    const footAt = lay(false, 400);
    subject = true;
    held.onFootFocus();
    held.onLayout(laid(0, BOX - 100));

    expect(restsAt()).toBe(footAt);
  });

  it('lets the host drag away while writing, and brings the box back with the keys', () => {
    const footAt = lay(false, 400);
    held.onFootFocus();
    held.onLayout(laid(0, KEYS_UP));
    held.keep();
    scrollTo.mockClear();
    held.onContentSizeChange(390, footAt + BOX);
    held.onLayout(laid(0, PAGE));
    expect(scrollTo).not.toHaveBeenCalled();

    held.onLayout(laid(0, KEYS_UP));
    expect(restsAt()).toBe(footAt + BOX - KEYS_UP);
  });

  it('stays put once the field lets go and the keys go down', () => {
    lay(false, 400);
    held.onFootFocus();
    held.onLayout(laid(0, KEYS_UP));
    held.onFootBlur();
    scrollTo.mockClear();
    held.onLayout(laid(0, PAGE));

    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('opens at its top when Send ends the typing and the page shortens before the field says so (sc-199878)', () => {
    lay(false, 1200);
    held.onFootFocus();
    held.endTyping();
    held.onLayout(laid(0, PAGE - BAR));

    expect(restsAt()).toBe(BAR + CHECK_TOP);
  });

  it('shows how the Send ended though the message box still has the focus', () => {
    lay(false, 1200);
    held.onFootFocus();
    const footAt = lay(true, 1300);

    expect(restsAt()).toBe(footAt - PAGE);
  });
});

const REFUSAL_TOP = 120;
const FOOT = 500;
const SHORT = 300;
const notPaused = { current: { on: true } };
const stream = { current: null };

/** Wired as the phone's conversation is: on its side the page takes the refusal only once the keys are down. */
function Stopped({
  keysUp,
  refusal,
  onItsSide,
}: {
  keysUp: boolean;
  refusal: number | null;
  onItsSide: boolean;
}) {
  const inStream = useHeldStream(stream, true, notPaused);
  const left = useRefusalLeft(refusal, keysUp);
  const holds = refusal != null && !keysUp && !left;
  const onPage = useHeldStream(page, holds, undefined, place, subjectFocused);
  const { endTyping, settle } = onPage;
  useLayoutEffect(() => {
    held = onPage;
  }, [onPage]);
  useLayoutEffect(() => {
    if (refusal != null) endTyping();
  }, [refusal, endTyping]);
  useLayoutEffect(() => {
    if (holds) settle();
  }, [holds, refusal, settle]);

  return (
    <HoldTop.Provider value={onItsSide && keysUp ? inStream.hold : onPage.hold}>
      {refusal != null && <Held>refusal</Held>}
    </HoldTop.Provider>
  );
}

describe.each([
  ['upright', false],
  ['on its side', true],
])("the page opens at Soirely's refusal, %s (sc-199878)", (_, onItsSide) => {
  const show = (keysUp: boolean, refusal: number | null) =>
    act(() => root.render(<Stopped keysUp={keysUp} refusal={refusal} onItsSide={onItsSide} />));
  const layPage = () => {
    place.current = { streamAt: 0, footAt: FOOT };
    held.onLayout(laid(0, SHORT));
    held.onContentSizeChange(390, FOOT + BOX);
  };

  it('with the keys already down', () => {
    show(false, null);
    layPage();
    show(false, 1);
    native.layCheck?.(laid(REFUSAL_TOP, 300));

    expect(restsAt()).toBe(REFUSAL_TOP);
  });

  it('with the keys up as Send is pressed, though its place is not laid out again', () => {
    show(true, null);
    layPage();
    show(true, 1);
    native.layCheck?.(laid(REFUSAL_TOP, 300));
    expect(scrollTo).not.toHaveBeenCalled();
    show(false, 1);
    held.onLayout(laid(0, SHORT + 1));

    expect(restsAt()).toBe(REFUSAL_TOP);
  });

  it('once for each refusal: not as the keys go down after more writing, but again on the next', () => {
    show(true, null);
    layPage();
    show(true, 1);
    native.layCheck?.(laid(REFUSAL_TOP, 300));
    show(false, 1);
    show(true, 1);
    scrollTo.mockClear();
    show(false, 1);
    expect(scrollTo).not.toHaveBeenCalled();

    show(true, 1);
    show(true, 2);
    show(false, 2);
    expect(restsAt()).toBe(REFUSAL_TOP);
  });
});

describe('the phone uses it', () => {
  const screen = readFileSync(
    join('src', 'demo', 'messages', 'MessagesScreen.tsx'),
    'utf8',
  ).replace(/\s+/gu, ' ');

  it.each([
    'const heldPage = useHeldStream(page, holdsPage, undefined, pageView, subjectFocused);',
    'if (checking || stopRefused) endTyping(); }, [checking, stopRefused, stopRefusals, endTyping]);',
    'const refusalHeld = stopRefused && !keysUp && !refusalLeft;',
    'pageView.current.stays = stopOnPage && refusalLeft;',
    'pageView.current.kept = keysWentDown && pageView.current.stays;',
    'onFocus={heldPage.onFootFocus} onBlur={heldPage.onFootBlur}',
    'pageView.current.streamAt = event.nativeEvent.layout.y; held.onLayout(event); settleHeldPage();',
    'pageView.current.footAt = event.nativeEvent.layout.y; settleHeldPage();',
  ])('%s', (wired) => {
    expect(screen).toContain(wired);
  });
});
