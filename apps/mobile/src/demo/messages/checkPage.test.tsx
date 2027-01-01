// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { type ReactNode, act, useLayoutEffect } from 'react';
import type { LayoutChangeEvent, ScrollViewInstance } from 'react-native';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useCheckPage } from '../../components/messages/useCheckPage.ts';
import { CHECK_REST } from '../../kit/checkSettle.ts';
import { Held, HoldBox } from './HoldTop.tsx';

const native = vi.hoisted(() => ({
  pending: new Set<() => void>(),
  layCheck: undefined as ((event: LayoutChangeEvent) => void) | undefined,
}));

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: (props: { children: ReactNode; onLayout: (event: LayoutChangeEvent) => void }) => {
    native.layCheck = props.onLayout;
    return props.children;
  },
}));
vi.mock('../../components/afterMount.ts', () => ({
  afterMount: (then: () => void) => {
    native.pending.add(then);
    return () => native.pending.delete(then);
  },
}));

const scrollTo = vi.fn();
const page = { current: { scrollTo } as unknown as ScrollViewInstance };
const laid = (y: number, height: number) =>
  ({ nativeEvent: { layout: { x: 0, y, width: 700, height } } }) as LayoutChangeEvent;

const PANE = 755;
const KEYS = 350;
const TO = 200;
const CHECK_TOP = 14;
const BOX = 300;
let checkFoot = 700;
let subject = false;
const subjectFocused = () => subject;

let pane: ReturnType<typeof useCheckPage>;
let host: HTMLElement;
let root: Root;

type Drawn = { on: boolean; outcome: string | null; checking: boolean };

function Pane({ on, outcome, checking }: Drawn) {
  const made = useCheckPage(page, { checking, on }, outcome, subjectFocused);
  useLayoutEffect(() => {
    pane = made;
  }, [made]);

  return <HoldBox.Provider value={made.box}>{on && <Held>check</Held>}</HoldBox.Provider>;
}

const draw = (on: boolean, outcome: string | null = null, checking = on) =>
  act(() => root.render(<Pane on={on} outcome={outcome} checking={checking} />));
const drawUpright = (outcome: string | null = null) => draw(false, outcome, true);

const contentIs = (extra = 0) => TO + checkFoot + BOX + extra;

function layPage(height = PANE, extra = 0) {
  native.layCheck?.(laid(CHECK_TOP, checkFoot - CHECK_TOP));
  pane.onStream(laid(TO, checkFoot));
  pane.onFoot(laid(TO + checkFoot, BOX + extra));
  pane.onContentSizeChange(700, contentIs(extra));
  pane.onLayout(laid(0, height));
}

function mounted() {
  const due = [...native.pending];
  native.pending.clear();
  for (const then of due) then();
}

const restsAt = () => {
  mounted();
  return scrollTo.mock.lastCall?.[0].y;
};

const stays = (then: () => void) => {
  mounted();
  scrollTo.mockClear();
  then();
  mounted();
  expect(scrollTo).not.toHaveBeenCalled();
};

const opens = () => {
  draw(false);
  draw(true);
  layPage();
};

const atTop = TO + CHECK_TOP;
const atFoot = () => TO + checkFoot + CHECK_REST - PANE;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  native.pending.clear();
  scrollTo.mockClear();
  checkFoot = 700;
  subject = false;
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("the tablet's check as one page (sc-216731, #8731)", () => {
  it('opens at the check, and settles again once a page opened in this commit is mounted', () => {
    draw(false);
    mounted();
    draw(true);
    expect(native.pending.size).toBe(1);
    layPage();
    expect(restsAt()).toBe(atTop);
  });

  it('brings a refusal into view once the taller check is mounted, over a drag made during the lookup', () => {
    opens();
    draw(true, 'unsure');
    mounted();
    pane.keep();
    draw(true, 'refused');
    checkFoot = 800;
    layPage();
    scrollTo.mockClear();
    expect(restsAt()).toBe(atFoot());
  });

  it('opens at its foot when it is reopened with its send unconfirmed', () => {
    opens();
    draw(false);
    draw(true, 'unsure');
    layPage();
    expect(restsAt()).toBe(atFoot());
  });

  it('scrolls nothing once it is off, nor for a move still waiting to be mounted', () => {
    opens();
    expect(native.pending.size).toBe(1);
    scrollTo.mockClear();
    draw(false);
    pane.onLayout(laid(0, PANE - KEYS));
    pane.onContentSizeChange(700, contentIs());
    pane.onFootFocus();
    mounted();
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('stays where the host dragged it as the check and the page are laid out again', () => {
    opens();
    pane.keep();
    stays(() => layPage(PANE, 40));

    draw(true, 'refused');
    layPage();
    pane.keep();
    stays(() => {
      checkFoot = 640;
      layPage();
    });
  });

  it('stays at the refusal while Send is pressed again, with no drag', () => {
    opens();
    draw(true, 'refused');
    layPage();
    draw(true);
    layPage();
    expect(restsAt()).toBe(atFoot());
  });

  it('stays at the refusal when the tablet is turned upright and back while Send is pressed again', () => {
    opens();
    draw(true, 'refused');
    layPage();
    draw(true);
    pane.keep();
    drawUpright();
    draw(true);
    layPage();
    expect(restsAt()).toBe(atFoot());
  });

  it('opens at the refusal when a Send that failed upright is pressed again and the tablet is turned', () => {
    draw(false);
    drawUpright();
    drawUpright('refused');
    drawUpright();
    draw(true);
    layPage();
    expect(restsAt()).toBe(atFoot());
  });

  it('opens at the check again once a check that failed is closed', () => {
    opens();
    draw(true, 'refused');
    layPage();
    opens();
    expect(restsAt()).toBe(atTop);
  });

  it('drops the drag when the check opens again', () => {
    opens();
    pane.keep();
    opens();
    expect(restsAt()).toBe(atTop);
  });

  it('keeps the message box above the keys as they come up and as lines are typed', () => {
    opens();
    pane.keep();
    pane.onFootFocus();
    layPage(PANE - KEYS);
    expect(restsAt()).toBe(contentIs() - (PANE - KEYS));
    layPage(PANE - KEYS, 40);
    expect(restsAt()).toBe(contentIs(40) - (PANE - KEYS));
  });

  it('brings the box back when the keys return to a field that kept its focus', () => {
    opens();
    pane.onFootFocus();
    layPage(PANE - KEYS);
    pane.keep();
    layPage(PANE);
    layPage(PANE - KEYS);
    expect(restsAt()).toBe(contentIs() - (PANE - KEYS));
  });

  it('lets the host drag away while writing, and stays put once the keys go', () => {
    opens();
    pane.onFootFocus();
    layPage(PANE - KEYS);
    pane.keep();
    stays(() => layPage(PANE - KEYS, 40));

    pane.onFootFocus();
    mounted();
    pane.onFootBlur();
    stays(() => layPage(PANE));
  });

  it('opens at the check though the message was still focused as Send was pressed', () => {
    draw(false);
    pane.onFootFocus();
    layPage(PANE - KEYS);
    draw(true);
    layPage(PANE);
    expect(restsAt()).toBe(atTop);
  });

  it('rests at its foot while a Send waits, and stays where the host drags it (sc-224837)', () => {
    opens();
    draw(true, 'waiting');
    expect(restsAt()).toBe(atFoot());
    layPage(PANE, 40);
    expect(restsAt()).toBe(atFoot());
    pane.keep();
    stays(() => layPage(PANE, 80));
  });
});

describe('the pane uses it', () => {
  const screen = readFileSync(
    join('src', 'demo', 'messages', 'MessagesScreen.tsx'),
    'utf8',
  ).replace(/\s+/gu, ' ');
  const from = screen.indexOf('function PaneConversation(');
  const conversation = screen.slice(from, screen.indexOf('function LoadingPane(', from));

  it.each([
    'const onePage = checkScrollsWhole(talk.columns, checking, fontScale);',
    "const waiting = draft != null && (sendWaits(draft) || scheduleWaits(draft)) ? 'waiting' : null;",
    "const checkPage = useCheckPage( page, { checking, on: onePage }, draft?.unsure != null ? 'unsure' : (notSent ?? waiting), subjectFocused, );",
    '(onePage ? stream : page).current?.scrollTo({ y: 0, animated: false }); if (!onePage) settleHeld();',
    'onScrollBeginDrag={onePage ? checkPage.keep : undefined} onLayout={checkPage.onLayout} onContentSizeChange={checkPage.onContentSizeChange}',
    'checkPage.onStream(event);',
    '<HoldBox.Provider value={checkPage.box}>',
    'onLayout={checkPage.onFoot} onFocus={checkPage.onFootFocus} onBlur={checkPage.onFootBlur}',
  ])('%s', (wired) => {
    expect(conversation).toContain(wired);
  });
});
