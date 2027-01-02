// @vitest-environment jsdom
import {
  type ComponentProps,
  type ReactNode,
  type Ref,
  act,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as OverviewFit from '../overviewStages/overviewStagesFit.ts';
import type { WriteFrame } from '../writeToGuests/WriteFrame.tsx';
import type { MessagesList } from '../writeToGuests/WriteList.tsx';
import type { WideButton } from '../writeToGuests/WriteParts.tsx';
import { AutomaticScreen } from './AutomaticScreen.tsx';
import type { AutomaticSheet } from './AutomaticSheet.tsx';
import { STARTS, STATE_KEYS, type StateKey } from './automaticStates.ts';
import type { Language } from './automaticWords.ts';

const device = vi.hoisted(() => ({
  layout: 'phone' as 'phone' | 'landscape' | 'portrait',
  places: {} as Record<string, { y: number; height: number }>,
  scrolls: [] as number[],
  /** How tall a page is, by its test ID, as it is laid out again. */
  grow: {} as Record<string, ((height: number) => void) | undefined>,
  pageTall: 5000,
  seen: 742,
  /** How tall the frame around the page is, where that is not as tall as the page. */
  frame: null as number | null,
  offset: 0,
  inset: 0,
  said: [] as string[],
  saysFor: 400,
  focus: [] as string[],
  told: [] as string[],
  /** Too little of the page would stay clear for its buttons to stand over it. */
  low: false,
  scale: 1,
  /** How wide a charge's amount is with its unit. */
  pair: 100,
}));
const { Drawn, Pressed, flat } = vi.hoisted(() => {
  interface DrawnProps {
    children?: ReactNode;
    ref?: Ref<unknown>;
    style?: unknown;
    testID?: string;
    label?: string;
    hint?: string;
    disabled?: boolean;
    onLayout?: (event: {
      nativeEvent: { layout: { y: number; width: number; height: number } };
    }) => void;
    onPress?: () => void;
    onPressIn?: () => void;
    onPressOut?: () => void;
    onPointerDown?: () => void;
    onPointerUp?: () => void;
    onPointerLeave?: () => void;
    onPointerCancel?: () => void;
    accessibilityLabel?: string;
    accessibilityRole?: string;
    accessibilityElementsHidden?: boolean;
    accessibilityState?: { checked?: boolean; selected?: boolean };
    accessibilityValue?: { text?: string };
    described?: string;
  }
  const flat = (style: unknown): Record<string, unknown> =>
    Array.isArray(style)
      ? Object.assign({}, ...style.map(flat))
      : ((style || {}) as Record<string, unknown>);
  const placed = (ref: Ref<unknown> | undefined) => (view: HTMLElement | null) => {
    if (view != null)
      Object.assign(view, {
        measureInWindow: (at: (x: number, y: number, wide: number, height: number) => void) => {
          const words = view.textContent ?? '';
          const named = view.dataset.testid ?? '';
          const starts = Object.keys(device.places).find((one) => words.startsWith(one)) ?? '';
          const { y, height } = device.places[named] ??
            device.places[starts] ?? { y: 0, height: 0 };
          at(0, y, 393, height);
        },
      });
    if (typeof ref === 'function') ref(view);
    else if (ref != null) ref.current = view;
  };
  /** Each view is as tall as its words are long, a point a letter. */
  const Drawn = ({
    children,
    ref,
    testID,
    style,
    onLayout,
    accessibilityLabel,
    ...rest
  }: DrawnProps) => {
    const own = useRef<HTMLDivElement>(null);
    const told = useRef(-1);
    useLayoutEffect(() => {
      const height =
        testID === 'demo.automatic.who.frame'
          ? (device.frame ?? device.seen)
          : testID === 'demo.automatic.resend.charge'
            ? 100
            : (own.current?.textContent?.length ?? 0);
      if (told.current === height) return;
      told.current = height;
      onLayout?.({
        nativeEvent: {
          layout: { y: 0, width: testID?.endsWith('.pair') ? device.pair : 353, height },
        },
      });
    });

    return (
      <div
        ref={(view) => {
          own.current = view;
          placed(ref)(view);
        }}
        data-testid={testID}
        data-least={flat(style).minHeight as number}
        data-clear={flat(style).paddingRight as number}
        data-left={flat(style).left as number}
        data-bottom={flat(style).bottom as number}
        data-unheard={rest.accessibilityElementsHidden}
        role={rest.accessibilityRole}
        aria-label={accessibilityLabel}
        onPointerDown={rest.onPointerDown}
        onPointerUp={rest.onPointerUp}
        onPointerLeave={rest.onPointerLeave}
        onPointerCancel={rest.onPointerCancel}
      >
        {children}
      </div>
    );
  };
  const Pressed = ({ children, ref, testID, label, disabled = false, ...rest }: DrawnProps) => (
    <button
      title={rest.hint}
      ref={placed(ref)}
      data-testid={testID}
      disabled={disabled}
      onMouseDown={rest.onPressIn}
      onMouseUp={rest.onPressOut}
      onClick={rest.onPress}
      aria-label={rest.accessibilityLabel}
      aria-valuetext={rest.described ?? rest.accessibilityValue?.text}
      aria-checked={rest.accessibilityState?.checked}
      aria-selected={rest.accessibilityState?.selected}
    >
      {label ?? children}
    </button>
  );

  return { Drawn, Pressed, flat };
});

vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('react-native', () => ({
  AccessibilityInfo: { isReduceMotionEnabled: () => Promise.resolve(true) },
  Animated: { View: Drawn },
  Platform: { OS: 'ios' },
  Pressable: Pressed,
  ScrollView: ({
    ref,
    children,
    testID,
    onContentSizeChange,
    onLayout,
    contentContainerStyle,
  }: {
    ref: Ref<unknown>;
    children: ReactNode;
    testID: string;
    onContentSizeChange?: (wide: number, height: number) => void;
    onLayout?: (event: { nativeEvent: { layout: { height: number } } }) => void;
    contentContainerStyle?: unknown;
  }) => {
    useImperativeHandle(ref, () => ({
      measureInWindow: (at: (x: number, y: number, wide: number, height: number) => void) =>
        at(0, 110, 393, 742),
      scrollTo: ({ y }: { y: number }) => device.scrolls.push(y),
      scrollToEnd: () => device.scrolls.push(-1),
    }));
    useEffect(() => {
      device.grow[testID] = (height) => onContentSizeChange?.(393, height);
    });
    useEffect(() => {
      onLayout?.({ nativeEvent: { layout: { height: device.seen } } });
      device.grow[testID]?.(device.pageTall);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
      <div
        data-testid={testID}
        data-inset={flat(contentContainerStyle).paddingHorizontal as number}
        data-room={flat(contentContainerStyle).paddingBottom as number}
      >
        {children}
      </div>
    );
  },
  StyleSheet: { create: (styles: unknown) => styles },
  Switch: () => null,
  View: Drawn,
  useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }),
}));
vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null, Path: () => null }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: device.inset }),
}));
vi.mock('../focusSettled.ts', () => ({ useFocusSettled: () => () => undefined }));
vi.mock('../../components/Screen.tsx', async () => ({
  SETTLED_MS: 0,
  ScreenScroll: (await import('react')).createContext(null),
  useWindowOrigin: () => 0,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: (view: HTMLElement | null) =>
    device.focus.push(view?.textContent || (view?.dataset.testid ?? 'title')),
  moveTabletKeys: () => undefined,
  useScreenReaderOn: () => false,
}));
vi.mock('../../components/ReadOut.tsx', () => ({
  readOut: (words: string) => void device.said.push(words),
  sayThenMove: (words: string, move: () => void) => {
    device.said.push(words);
    const then = setTimeout(move, device.saysFor);

    return () => clearTimeout(then);
  },
  moveThenSay: (words: string, move: () => void) => {
    move();
    device.said.push(words);
  },
}));
vi.mock('../../components/MessageMarks.tsx', () => ({
  DeliveryMark: () => null,
  MessageGlyph: () => null,
}));
vi.mock('../../components/Summary.tsx', () => ({ TurningMark: () => null }));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: device.layout, tell: (words: string) => device.told.push(words) }),
  useShellLayout: () => device.layout,
}));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 64 }));
vi.mock('../../components/Text.tsx', async () => ({
  TitleCap: (await import('react')).createContext(1),
}));
vi.mock('../../components/useSystemBack.ts', () => ({ useSystemBack: () => undefined }));
vi.mock('../../layout/useLayout.ts', () => ({ useSideListWidth: () => 330 }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  KitMark: () => null,
  LOOK: {},
  Notice: Drawn,
}));
vi.mock('../events/Route.tsx', () => ({ EventsShell: Drawn }));
vi.mock('../guestList/GuestListParts.tsx', () => ({ Avatar: () => null }));
vi.mock('../layerHooks.ts', () => ({
  hiddenBehind: (covered: boolean) => (covered ? { accessibilityElementsHidden: true } : {}),
  useArrival: () => ({ current: null }),
  useLayerScroll: () => ({
    offset: { current: device.offset },
    handlers: {},
    laidOut: () => undefined,
    resized: () => undefined,
  }),
  useRise: () => 0,
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  AtFirstLine: Drawn,
  Chevron: () => null,
  Hairline: () => null,
  JewelDisc: () => null,
  Mark: () => null,
  PillWords: Drawn,
  Words: Drawn,
  useMarkSize: (size: number) => size,
  useStacked: () => device.scale > 1.35,
  useTextScale: () => device.scale,
}));
vi.mock('../overviewStages/overviewStagesFit.ts', async (actual) => ({
  ...(await actual<typeof OverviewFit>()),
  lineIsHeld: (foot: number, fade: number) =>
    !device.low && (device.frame == null || fade - foot >= 240),
}));
vi.mock('../writeToGuests/WriteEvent.tsx', () => ({ EventLine: () => null }));
vi.mock('../writeToGuests/WriteFrame.tsx', () => ({
  useFoot: () => 110,
  useGutter: () => 20,
  WriteFrame: ({
    children,
    backToList,
    backWords,
    alone,
    over,
  }: ComponentProps<typeof WriteFrame>) => (
    <div data-testid="frame" data-alone={alone === true && device.layout === 'phone'}>
      {backToList != null && (
        <button data-testid="back" aria-label={backWords?.said} onClick={backToList}>
          {backWords?.name ?? 'Messages'}
        </button>
      )}
      {children}
      {device.layout === 'phone' && over?.children}
    </div>
  ),
}));
vi.mock('../writeToGuests/WriteLayer.tsx', () => ({
  LayerBody: Drawn,
  useWholeWindow: () => ({ width: 393, height: 852 }),
}));
vi.mock('../writeToGuests/WriteList.tsx', () => ({
  Listed: Drawn,
  MessagesList: ({ automatic, inbox }: ComponentProps<typeof MessagesList>) => (
    <div data-testid="list">
      {automatic}
      {inbox}
    </div>
  ),
  OnMark: ({ word }: { word: string }) => word,
  Row: ({ title, line, chosen, ...rest }: { title: string; line: string; chosen?: boolean }) => (
    <Pressed {...rest} accessibilityState={{ selected: chosen === true }}>
      {title} {line}
    </Pressed>
  ),
  Section: Drawn,
  useUnbroken: () => (words: string) => words,
}));
vi.mock('../writeToGuests/WriteParts.tsx', () => ({
  Card: Drawn,
  HelpLine: ({ words }: { words: string }) => words,
  LinkButton: Pressed,
  PRESS_ROUND: {},
  TickBox: () => null,
  WideButton: ({ kind, spoken, ...rest }: ComponentProps<typeof WideButton>) => (
    <span data-kind={kind}>
      <Pressed {...(rest as object)} accessibilityLabel={spoken as string} />
    </span>
  ),
}));
vi.mock('./AutomaticNotice.tsx', () => ({ AutomaticNotice: () => null }));
vi.mock('./AutomaticPreview.tsx', () => ({ PreviewSheet: () => null }));
vi.mock('./AutomaticReplyBy.tsx', () => ({ ReplyBySaved: () => null, SetReplyBy: () => null }));
vi.mock('./AutomaticRules.tsx', () => ({ DeliveryRules: () => null }));
vi.mock('./AutomaticSaving.tsx', () => ({ SavingLine: Drawn }));
vi.mock('./AutomaticSheet.tsx', () => ({
  AutomaticSheet: ({ title, children, onClose }: ComponentProps<typeof AutomaticSheet>) => (
    <div role="dialog" aria-label={title}>
      <button data-testid="close" onClick={onClose} />
      {children}
    </div>
  ),
}));

const SAVED_MS = 900;
const COUNTED_MS = 700;
const ABIODUN = 'demo.automatic.who.guest.abiodun-salako';
const CARD = 'demo.automatic.before';
const ROW = 'demo.automatic.inbox.before.2026-11-04';
const SHUTTLE = 'demo.automatic.inbox.shuttle';
const RECEIPT = 'demo.automatic.who';
const REVIEW = 'demo.automatic.resend';
const SEND = `${REVIEW}.send`;
const NOTICE = `${REVIEW}.notice`;
const WHO_STATES = STATE_KEYS.filter((key) => STARTS[key]().who != null);

let host: HTMLElement;
let root: Root;

const find = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
const there = (testID: string) => {
  const view = find(testID);
  if (view == null) throw new Error(`${testID} is not on the page`);

  return view;
};
/** What a planner reads there, without what is laid out only to be measured. */
const words = (testID: string) => {
  const copy = there(testID).cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[data-unheard="true"]').forEach((one) => one.remove());

  return (copy.textContent ?? '').replaceAll('\u00a0', ' ');
};
const inSight = (testID: string) => find(testID)?.closest('[data-unheard="true"]') === null;
const press = (...testIDs: string[]) =>
  testIDs.forEach((testID) => act(() => there(testID).click()));
const touch = (testID: string, kind: 'pointerdown' | 'pointerup' | 'pointercancel') =>
  act(() => void there(testID).dispatchEvent(new MouseEvent(kind, { bubbles: true })));
/** The pointer goes off it, to nothing the page is told of. */
const leave = (testID: string) =>
  act(
    () =>
      void there(testID).dispatchEvent(
        new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body }),
      ),
  );
/** A finger that comes down and lifts on it, as a browser tells a press. */
const tap = (testID: string) => {
  touch(testID, 'pointerdown');
  touch(testID, 'pointerup');
  press(testID);
};
const wait = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
const open = (
  state: StateKey,
  layout: typeof device.layout = 'phone',
  language: Language = 'en',
) => {
  device.layout = layout;
  act(() =>
    root.render(<AutomaticScreen key={`${state}.${language}`} state={state} language={language} />),
  );
};
const guests = () =>
  [...host.querySelectorAll<HTMLElement>('[data-testid^="demo.automatic.who.guest."]')].map(
    ({ dataset }) => dataset.testid?.split('.').at(-1),
  );

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  Object.assign(device, {
    places: {},
    scrolls: [],
    pageTall: 5000,
    seen: 742,
    frame: null,
    offset: 0,
    inset: 0,
    said: [],
    focus: [],
    told: [],
    low: false,
    scale: 1,
    pair: 100,
  });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('who a sent message reached', () => {
  it.each(['phone', 'landscape', 'portrait'] as const)(
    'opens from its row in Messages, on a %s, and goes back to that row or to the list',
    (layout) => {
      open('before-sent', layout);
      if (layout === 'phone') press('back');
      press(ROW);
      expect(words(RECEIPT)).toContain('Reached 65 of 66');
      expect(inSight('list')).toBe(layout !== 'phone');
      expect(there(ROW).ariaSelected).toBe(String(layout !== 'phone'));
      if (layout !== 'phone') return;
      press('back');

      expect([find(RECEIPT), inSight('list')]).toEqual([null, true]);
    },
  );

  it.each(['phone', 'landscape', 'portrait'] as const)(
    'opens for a written message too, from its row in Done, on a %s (AM-24)',
    async (layout) => {
      open('before-sent', layout);
      if (layout === 'phone') press('back');
      expect(words(SHUTTLE)).toContain('Reached 63 of 64');
      await wait(0);
      device.focus.length = 0;
      press(SHUTTLE);
      expect(words(RECEIPT)).toContain('Shuttle times');
      expect(words(RECEIPT)).toContain('Reached 63 of 64');
      expect(device.told).toEqual([]);
      expect(there(ROW).ariaSelected).toBe('false');
      expect(there(SHUTTLE).ariaSelected).toBe(String(layout !== 'phone'));
      if (layout !== 'phone') return;
      await wait(0);
      press('back');
      await wait(0);

      expect(find(RECEIPT)).toBeNull();
      expect(device.focus).toEqual(['Shuttle times', expect.stringContaining('Shuttle times')]);
    },
  );

  it.each(
    (['landscape', 'portrait'] as const).flatMap((layout) => [
      [layout, ROW, SHUTTLE, 'Shuttle times'] as const,
      [layout, SHUTTLE, ROW, 'Automatic · Before you come'] as const,
    ]),
  )(
    'starts afresh, at its title, from another one open on a %s: %s to %s',
    async (layout, first, next, title) => {
      open('before-sent', layout);
      press(first);
      await wait(0);
      const pane = there(RECEIPT);
      device.focus.length = 0;
      press(next);
      await wait(0);

      expect(words(RECEIPT)).toContain(title);
      expect(there(RECEIPT)).not.toBe(pane);
      expect(device.focus).toEqual([title]);
    },
  );

  it('goes to the title of another one from a review of a resend', async () => {
    open('resend', 'landscape');
    device.focus.length = 0;
    press(SHUTTLE);
    await wait(0);

    expect([find(REVIEW), device.focus]).toEqual([null, ['Shuttle times']]);
  });

  it('takes the screen reader to its title, and back to the row', async () => {
    open('before-sent');
    press('back');
    await wait(0);
    device.focus.length = 0;
    press(ROW);
    await wait(0);
    press('back');
    await wait(0);

    expect(device.focus).toEqual([
      'Automatic · Before you come',
      expect.stringContaining('Automatic · Before you come'),
    ]);
  });

  it('opens from its card over the timeline, which keeps its place under it', async () => {
    open('before-sent');
    const timeline = there(CARD);
    press(`${CARD}.who`);
    expect([there('back').textContent, there('back').ariaLabel]).toEqual([
      'Back',
      'Back, Automatic messages',
    ]);
    expect(inSight(CARD)).toBe(false);
    device.focus.length = 0;
    press('back');
    await wait(0);

    expect(find(CARD)).toBe(timeline);
    expect([find(RECEIPT), inSight(CARD)]).toEqual([null, true]);
    expect(device.focus).toEqual([expect.stringContaining('Who it reached')]);
  });

  it.each(['landscape', 'portrait'] as const)(
    'takes the screen reader to the timeline’s title from a receipt its card did not open, on a %s',
    async (layout) => {
      const leave = async (opens: string) => {
        press(opens);
        await wait(0);
        device.focus.length = 0;
        press('demo.automatic.summary');
        await wait(0);

        return [...device.focus];
      };
      open('before-sent', layout);
      const fromCard = await leave(`${CARD}.who`);
      const fromRow = await leave(ROW);

      expect(fromCard).toEqual([expect.stringContaining('Who it reached')]);
      expect(fromRow).toEqual(['Automatic messages']);
    },
  );

  it.each(WHO_STATES)('has one filled button at most, from the link to %s', (state) => {
    open(state);
    const main = [...host.querySelectorAll<HTMLElement>('[data-kind="main"]')].filter(
      (one) => one.closest('[data-unheard="true"]') == null,
    );
    const nobody = ['who', 'who-rule', 'who-filter', 'who-long-name', 'who-from-card'];

    expect(main.length).toBeLessThanOrEqual(1);
    if (nobody.includes(state)) expect(find(`${RECEIPT}.resend`)).toBeNull();
  });

  it('has a phone to itself with only its way back, where the planner wrote the message', () => {
    open('who-written');

    expect(there('frame').dataset.alone).toBe('true');
    expect([there('back').textContent, there('back').ariaLabel]).toEqual(['Back', 'Back']);
    expect(words(RECEIPT)).toContain('Not reached · 1');
  });

  it('shows the group that is picked in Filter, and closes it', () => {
    open('who-filter');
    expect(there(`${RECEIPT}.filter.everyone`).ariaChecked).toBe('true');
    press(`${RECEIPT}.filter.notReached`);

    expect(find(`${RECEIPT}.filter.everyone`)).toBeNull();
    expect(guests()).toEqual(['abiodun-salako']);
    expect(words(`${RECEIPT}`)).toContain('Not reached · 1');
  });

  it('opens at its rule where the link to that was pressed, and only then', () => {
    open('who-rule');
    expect(device.scrolls).toEqual([-1]);
    press('back', ROW);

    expect(device.scrolls).toEqual([-1]);
  });

  it.each([
    ['is all in sight', 300, 180, []],
    ['is under the tabs', 480, 300, [450 - 110 - 26]],
    ['is taller than what is in sight', 480, 900, [520 - 110 - 8]],
  ] as const)(
    'goes on to a guest only as far as it has to: what can be done %s',
    (_, y, height, scrolls) => {
      device.places['Everyone · 66'] = { y: y - 30, height: 50 };
      device.places['No email address · 1'] = { y, height };
      device.places['Abiodun Salako'] = { y: 520, height: 22 };
      open('who-address-added');

      expect(device.scrolls).toEqual(scrolls);
    },
  );

  it('names each guest and no whole group, which TalkBack would read in one go', () => {
    open('who');
    const named = (view: Element) =>
      [...view.querySelectorAll<HTMLElement>('[data-testid]')].map(({ dataset }) => dataset.testid);
    const around = named(there(RECEIPT)).filter((one) => named(there(one ?? '')).length > 20);

    expect(around).toEqual([]);
  });

  it('goes to its rule, and takes the screen reader there', async () => {
    open('who');
    press(`${RECEIPT}.rule`);
    await wait(0);

    expect([device.scrolls, device.focus]).toEqual([[-1], ['When it goes']]);
  });

  it.each(['phone', 'landscape', 'portrait'] as const)(
    'has the way to a resend in line with the list on a %s',
    (layout) => {
      open('who-several', layout);
      const foot = there('demo.automatic.who.resend').closest<HTMLElement>('[data-left]');

      expect(foot?.dataset.left).toBe(there('demo.automatic.who').dataset.inset);
    },
  );

  it.each([
    [0, 12],
    [34, 20],
  ])(
    'stands what is over the tabs 16 clear of them, over an inset of %s (sc-190505)',
    (inset, bar) => {
      device.inset = inset;
      const standsAt = (testID: string) =>
        there(testID).closest<HTMLElement>('[data-bottom]')?.dataset.bottom;
      const clear = String(bar + 64 + 16);

      open('who-several');
      expect(standsAt('demo.automatic.who.resend')).toBe(clear);
      open('who-view-only');
      expect(standsAt(`${RECEIPT}.readOnly`)).toBe(clear);
    },
  );

  it('only says why there is no Send to a member who may not', () => {
    open('who-view-only');

    expect(find(`${RECEIPT}.resend`)).toBeNull();
    expect(words(`${RECEIPT}.readOnly`)).toBe('Only someone who can change Messages can send.');
    expect(host.querySelector('[data-testid*="markTold"], [data-testid*=".add"]')).toBeNull();
  });
});

describe('a guest’s own send', () => {
  const NAMED = 'Send to Abiodun Salako again';
  const inRow = () => [...there(ABIODUN).querySelectorAll('button')].map((one) => one.textContent);

  it('is the only send while it is offered, over Not now, with what came of it under both', async () => {
    open('who-refuses');
    expect(inRow()).toEqual([NAMED, 'Not now']);
    expect(find(`${RECEIPT}.resend`)).toBeNull();
    press(`${RECEIPT}.send`);
    await wait(SAVED_MS);

    expect(inRow()).toEqual([NAMED, 'Not now']);
    const refusal = there(`${RECEIPT}.refused`);
    const notNow = there(`${RECEIPT}.notNow`);
    expect(notNow.compareDocumentPosition(refusal)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect([device.said, device.focus]).toEqual([
      ['Not sent. Abiodun Salako is still not reached. Try again.'],
      [],
    ]);
  });

  it('leaves nothing to press where Not now stood, and gives the way to a resend', () => {
    open('who-address-added');
    press(`${RECEIPT}.notNow`);

    expect(inRow()).toEqual(['Add a phone number', 'Mark as told in person']);
    expect(there(`${RECEIPT}.markTold.abiodun-salako`).parentElement?.dataset.clear).toBe('78');
    expect(there(`${RECEIPT}.resend`).textContent).toBe('Review resend options');
  });

  it('says once that it went, with the screen reader on the guest', async () => {
    open('who-address-added');
    press(`${RECEIPT}.send`);
    await wait(SAVED_MS);

    expect(device.said).toEqual(['Sent to Abiodun Salako.']);
    expect(device.focus).toEqual(['Abiodun Salako']);
    expect(words(ABIODUN)).toContain('Email · Sent · 09:44');
  });

  it('changes and says nothing once its page is left', async () => {
    open('who-refuses');
    press(`${RECEIPT}.send`, 'back');
    device.focus.length = 0;
    await wait(2 * SAVED_MS);

    expect(device.said).toEqual([]);
    expect(find(RECEIPT)).toBeNull();
  });
});

describe('the review of a resend', () => {
  const by = (channel: string) => `${REVIEW}.by.${channel}`;
  const FORMS = `[data-testid="${REVIEW}.forms"]`;
  const rooms = () =>
    [...there(`${REVIEW}.card`).children]
      .filter((one) => [...one.children].some((child) => child.matches(FORMS)))
      .map((one) => ({
        least: Number((one as HTMLElement).dataset.least),
        has: [...one.children].find((child) => !child.matches(FORMS))?.textContent?.length ?? 0,
      }));

  const measured = () =>
    [...there(`${REVIEW}.card`).querySelectorAll('[data-unheard="true"]')]
      .filter((one) => one.parentElement?.closest('[data-unheard="true"]') == null)
      .filter((one) => (one as HTMLElement).dataset.testid !== `${REVIEW}.held`)
      .map((one) => one.textContent);

  it.each(['resend', 'resend-long-name'] as const)(
    'keeps Send where it is in %s whichever channels are ticked',
    async (state) => {
      Object.assign(device, { seen: 5000, low: true });
      open(state);
      const at = rooms().map(({ least }) => least);
      expect(at).toHaveLength(3);
      for (const channel of ['sms', 'whatsapp', 'email', 'sms', 'whatsapp', 'sms']) {
        if (!(there(by(channel)) as HTMLButtonElement).disabled) press(by(channel));
        await wait(COUNTED_MS);
        expect(rooms().map(({ least }) => least)).toEqual(at);
        for (const { least, has } of rooms()) expect(has).toBeLessThanOrEqual(least);
      }
    },
  );

  const CHECKED = [
    'resend-people-change',
    'resend-cost-changes',
    'resend-both-change',
    'resend-two-change',
    'resend-five',
  ] as const;

  it.each(
    CHECKED.flatMap((state) =>
      (['en', 'es', 'fr', 'pt'] as const).flatMap((language) =>
        [
          'nothing',
          'whatsapp',
          'sms',
          'email',
          'whatsapp, sms',
          'whatsapp, email',
          'whatsapp, sms, email',
        ].map((first) => [state, language, first] as const),
      ),
    ),
  )(
    'has room from the start for what the last check leaves in %s, in %s, after %s',
    async (state, language, first) => {
      Object.assign(device, { seen: 5000, low: true });
      open(state, 'phone', language);
      const at = rooms().map(({ least }) => least);
      const taken = measured();
      for (const channel of first === 'nothing' ? [] : first.split(', ')) {
        if (!(there(by(channel)) as HTMLButtonElement).disabled) press(by(channel));
        await wait(COUNTED_MS);
      }
      press(SEND);
      await wait(SAVED_MS);
      if (first === 'nothing') expect(find(NOTICE)).not.toBeNull();
      if (find(SEND) == null) return;

      expect(measured()).toEqual(taken);
      expect(rooms().map(({ least }) => least)).toEqual(at);
      for (const { least, has } of rooms()) expect(has).toBeLessThanOrEqual(least);
    },
    15_000,
  );

  it('keeps Send over the foot by the frame, however short a screen reader leaves the page', () => {
    Object.assign(device, { frame: 742, seen: 200 });
    open('resend');

    expect(there(`${REVIEW}.card`).contains(there(SEND))).toBe(false);
  });

  it('keeps no room where the card would be taller than what is in sight', async () => {
    const least = () => rooms().map((one) => one.least);
    Object.assign(device, { seen: 5000, low: true });
    open('resend-both-change');
    const kept = least();
    device.seen = 300;
    open('resend-two-change');
    const fits = least();
    press(SEND);
    await wait(SAVED_MS);

    expect(kept.every((one) => one > 0)).toBe(true);
    expect([fits, least()]).toEqual([
      [0, 0],
      [0, 0, 0],
    ]);
  });

  it('drops a Send that overlaps a count, or is held across it', async () => {
    open('resend');
    press(by('sms'), SEND);
    await wait(COUNTED_MS);
    press(by('sms'));
    touch(SEND, 'pointerdown');
    await wait(COUNTED_MS);
    press(SEND);
    touch(SEND, 'pointerup');
    await wait(COUNTED_MS + SAVED_MS);
    expect([inSight(REVIEW), device.said]).toEqual([true, []]);
    touch(SEND, 'pointerdown');
    press(SEND);
    await wait(SAVED_MS);

    expect([find(REVIEW), device.said.length]).toEqual([null, 1]);
  });

  it.each([
    ['resend-people-change', 'The recipient list has changed.', /\(new\)|no longer included/u],
    ['resend-cost-changes', 'The cost has changed.', /\(was \d+\)/u],
    ['resend-both-change', 'The recipient list and the cost have changed.', /\(was \d+\)/u],
    [
      'resend-two-change',
      'The recipient list and the cost have changed.',
      /To Abiodun Salako \(n/u,
    ],
    ['resend-five', 'The recipient list and the cost have changed.', /1 recipient1 guest added3/u],
  ] as const)(
    'sends nothing in %s, says so once with the focus where it was, and waits for a fresh press',
    async (state, notice, answer) => {
      device.offset = 0;
      open(state);
      expect(find(NOTICE)).toBeNull();
      press(SEND);
      expect((there(by('sms')) as HTMLButtonElement).disabled).toBe(true);
      await wait(SAVED_MS);
      expect(words(NOTICE)).toContain(`${notice} Nothing was sent.`);
      expect(words(`${REVIEW}.card`)).toMatch(answer);
      expect([device.said, device.focus]).toEqual([[words(NOTICE)], []]);
      await wait(2 * SAVED_MS);
      expect(device.said).toHaveLength(1);
      press(SEND);
      await wait(SAVED_MS);

      expect(find(REVIEW)).toBeNull();
      expect(device.said).toHaveLength(2);
    },
  );

  it('takes a held press and rapid presses through a swap that leaves the same total for none', async () => {
    open('resend-two-change');
    touch(SEND, 'pointerdown');
    press(SEND, SEND, SEND);
    await wait(SAVED_MS);
    press(SEND);
    touch(SEND, 'pointerup');
    await wait(2 * SAVED_MS);
    expect(words(SEND)).toBe('Send to 2 people');
    expect(device.said).toEqual([words(NOTICE)]);
    tap(SEND);
    await wait(SAVED_MS);

    expect([find(REVIEW), device.said.length]).toEqual([null, 2]);
  });

  it('refuses a second finger that came down while the list was checked, however late it lifts (AM-19)', async () => {
    open('resend-both-change');
    tap(SEND);
    await wait(300);
    touch(SEND, 'pointerdown');
    await wait(3 * SAVED_MS);
    expect(find(NOTICE)).not.toBeNull();
    touch(SEND, 'pointerup');
    press(SEND);
    await wait(2 * SAVED_MS);
    expect(words(SEND)).toBe('Send to 2 people');

    tap(SEND);
    await wait(SAVED_MS);
    expect(find(REVIEW)).toBeNull();
  });

  it('refuses a finger still coming down on what the change moved, and takes the next one (AM-20)', async () => {
    open('resend-five');
    tap(SEND);
    await wait(SAVED_MS);
    expect(find(NOTICE)).not.toBeNull();
    for (let taps = 0; taps < 4; taps += 1) {
      tap(SEND);
      await wait(500);
    }
    await wait(SAVED_MS);
    expect(find(REVIEW)).not.toBeNull();

    tap(SEND);
    await wait(SAVED_MS);
    expect(find(REVIEW)).toBeNull();
  });

  it.each([by('whatsapp'), by('email'), `${REVIEW}.change`])(
    'refuses on %s a finger held through the check or still coming down, and takes the next one',
    async (control) => {
      open('resend-both-change');
      const ticks = () => [by('whatsapp'), by('email')].map((one) => there(one).ariaChecked);
      const was = ticks();
      tap(SEND);
      await wait(300);
      touch(control, 'pointerdown');
      await wait(3 * SAVED_MS);
      expect(find(NOTICE)).not.toBeNull();
      touch(control, 'pointerup');
      press(control);
      for (let taps = 0; taps < 3; taps += 1) {
        tap(control);
        await wait(500);
      }
      await wait(COUNTED_MS);
      expect([find(NOTICE) != null, ticks()]).toEqual([true, was]);

      tap(control);
      await wait(COUNTED_MS);
      expect(find(NOTICE)).toBeNull();
    },
  );

  it('takes one channel straight after another, and one whose finger is down as the count lands', async () => {
    open('resend-both-change');
    const ticked = () => [by('sms'), by('whatsapp')].map((one) => there(one).ariaChecked);
    expect(ticked()).toEqual(['true', 'false']);
    tap(by('sms'));
    touch(by('whatsapp'), 'pointerdown');
    await wait(COUNTED_MS);
    touch(by('whatsapp'), 'pointerup');
    press(by('whatsapp'));
    await wait(COUNTED_MS);

    expect(ticked()).toEqual(['false', 'true']);
  });

  it.each(['leaves', 'is cancelled'] as const)(
    'takes a key after a pointer that came down on Send and %s',
    async (ends) => {
      open('resend');
      touch(SEND, 'pointerdown');
      if (ends === 'leaves') leave(SEND);
      else touch(SEND, 'pointercancel');
      press(by('sms'));
      await wait(COUNTED_MS);
      press(SEND);
      await wait(SAVED_MS);

      expect(find(REVIEW)).toBeNull();
    },
  );

  it('still refuses a mouse held across the check that leaves Send and comes back to lift', async () => {
    open('resend-both-change');
    tap(SEND);
    await wait(300);
    touch(SEND, 'pointerdown');
    leave(SEND);
    await wait(3 * SAVED_MS);
    touch(SEND, 'pointerup');
    press(SEND);
    await wait(SAVED_MS);

    expect([find(REVIEW) != null, find(NOTICE) != null]).toEqual([true, true]);
  });

  it('takes a key straight after a click whose mouse has since gone off Send', async () => {
    open('resend-both-change');
    tap(SEND);
    await wait(SAVED_MS);
    leave(SEND);
    press(SEND);
    await wait(SAVED_MS);

    expect(find(REVIEW)).toBeNull();
  });

  it('takes a key or a screen reader at once, which no finger comes before', async () => {
    open('resend-both-change');
    press(SEND);
    await wait(SAVED_MS);
    expect(find(NOTICE)).not.toBeNull();
    press(SEND);
    await wait(SAVED_MS);

    expect(find(REVIEW)).toBeNull();
  });

  it.each(['phone', 'landscape', 'portrait'] as const)(
    'stays open with nobody left, Change it alone to press and the focus on its heading once that is said (%s)',
    async (layout) => {
      open('resend-nobody-left', layout);
      press(SEND);
      await wait(SAVED_MS);
      const card = there(`${REVIEW}.card`);
      const change = there(`${REVIEW}.change`);
      expect(device.said).toEqual(['Nothing was sent. No guests can receive this message.']);
      expect(words(NOTICE)).toBe(device.said[0]);
      expect(words(`${REVIEW}.chosen`)).toBe('Selected channels: Email and SMS');
      expect([...card.querySelectorAll('button'), find(SEND)]).toEqual([null]);
      expect(change.title).toMatch(/^Add an email address .+ Use ‘Change it’ to return/u);
      expect(device.focus).toEqual([]);
      await wait(device.saysFor);
      expect(device.focus).toEqual(['None of the 2 can be told yet']);
      press(`${REVIEW}.change`);

      expect([find(REVIEW), inSight(RECEIPT), device.said.length]).toEqual([null, true, 1]);
    },
  );

  it('keeps the channels, and the focus on the one pressed, where another could tell somebody', async () => {
    open('resend');
    const sms = there(by('sms'));
    press(by('sms'));
    await wait(COUNTED_MS);
    expect(there(by('sms'))).toBe(sms);
    open('resend-other-channel');
    const chip = there(by('sms'));
    expect([find(SEND), find(`${REVIEW}.chosen`)]).toEqual([null, null]);
    press(by('sms'));
    await wait(COUNTED_MS);

    expect(there(by('sms'))).toBe(chip);
    expect([words(SEND), find(NOTICE), device.focus]).toEqual(['Send to 1 person', null, []]);
    expect(device.said).toEqual(['Send to 1 person']);
    press(by('whatsapp'));
    await wait(COUNTED_MS);

    expect(device.said).toEqual(['Send to 1 person']);
  });

  it('gives the lists in full over the review, and Close goes back to what opened them', async () => {
    open('resend-counted');
    const before = words(`${REVIEW}.card`);
    press(`${REVIEW}.lists`);
    const sheet = host.querySelector('[role="dialog"]');
    expect(sheet?.ariaLabel).toBe('Guest lists');
    expect(sheet?.textContent).toBe(
      '1 recipientAbiodun Salako (new)3 guests removedAdaora NnamdiAlhaji Musa BelloAmaka Eze',
    );
    press('close');
    await wait(0);

    expect(host.querySelector('[role="dialog"]')).toBeNull();
    expect(device.focus).toEqual(['View guest lists']);
    expect([words(`${REVIEW}.card`), device.said]).toEqual([before, []]);
  });

  it('goes up by the height of the notice, and back down as that goes', async () => {
    device.low = true;
    device.places[`${REVIEW}.lift`] = { y: 210, height: 39 };
    open('resend-people-change');
    press(SEND);
    await wait(SAVED_MS);
    expect(device.scrolls).toEqual([49]);
    device.offset = 49;
    press(by('sms'));
    await wait(COUNTED_MS);

    expect([find(NOTICE), device.scrolls]).toEqual([null, [49, 0]]);
  });

  it('goes up again once the page is long enough to', () => {
    Object.assign(device, { pageTall: 742, low: true });
    device.places[`${REVIEW}.lift`] = { y: 210, height: 39 };
    open('resend-cost-changed');
    const short = device.scrolls.length;
    act(() => device.grow[REVIEW]?.(742 + 49));
    act(() => device.grow[REVIEW]?.(742 + 60));

    expect(device.scrolls.slice(short)).toEqual([49]);
  });

  it('goes no further than the notice where larger text has that above what is in sight', async () => {
    device.offset = 400;
    device.places[`${REVIEW}.lift`] = { y: 60, height: 90 };
    open('resend-people-change');
    press(SEND);
    await wait(SAVED_MS);

    expect(device.scrolls).toEqual([400 + 60 - 110 - 8]);
  });

  it.each(['phone', 'landscape', 'portrait'] as const)(
    'has the charge, Send and Change it over the page, where nothing the card says moves them (%s)',
    async (layout) => {
      open('resend-both-change', layout);
      const bar = () =>
        ['charge', 'send', 'change'].map((one) => find(`${REVIEW}.${one}`)?.textContent);
      const card = there(`${REVIEW}.card`);
      expect(bar()).toEqual(['Text cost: 1 credit', 'Send to 2 people', 'Change it']);
      expect(card.contains(there(SEND))).toBe(false);
      expect(words(`${REVIEW}.card`)).not.toContain('Texts use');
      press(SEND);
      await wait(SAVED_MS);

      expect(bar()).toEqual(['Text cost: 2 credits', 'Send to 2 people', 'Change it']);
      expect(words(`${REVIEW}.card`)).toContain('Texts use 2 credits (was 1).');
      expect([rooms(), device.scrolls]).toEqual([[], []]);
    },
  );

  it('goes back up to a notice that came above what is in sight, and stays put for one in sight', async () => {
    device.offset = 200;
    device.places[`${REVIEW}.lift`] = { y: 60, height: 39 };
    open('resend-people-change');
    press(SEND);
    await wait(SAVED_MS);
    expect(device.scrolls).toEqual([200 + 60 - 110 - 8]);
  });

  it('goes down to a notice that came under the foot, and holds Send for a fresh press', async () => {
    device.places[`${REVIEW}.lift`] = { y: 710, height: 39 };
    open('resend-same-count');
    press(SEND);
    await wait(SAVED_MS);
    expect(device.scrolls[0]).toBe(710 - 110 - 8);
    expect(new Set(device.scrolls).size).toBe(1);
    act(() => device.grow[REVIEW]?.(6000));
    const settled = device.scrolls.length;
    act(() => device.grow[REVIEW]?.(6100));

    expect([device.scrolls.length, find(REVIEW) != null]).toEqual([settled, true]);
  });

  it('ends over the tabs’ own fade at larger text, with 8 clear of it', () => {
    Object.assign(device, { low: true, scale: 3.571 });
    open('resend-1250', 'phone', 'es');

    expect(there(REVIEW).dataset.room).toBe('96');
  });

  it('makes room for a third line of the charge as it opens, before anything is pressed', () => {
    Object.assign(device, { low: true, scale: 3.571, pair: 900, seen: 130 });
    open('resend-12500', 'phone', 'es');
    const charge = [...there(`${REVIEW}.charge`).children].map((one) => one.textContent);

    expect(charge.slice(-3)).toEqual(['Coste SMS:', '12.500', 'créditos']);
    expect(Number(there(REVIEW).dataset.room)).toBeLessThan(96);
  });

  it('draws a WhatsApp charge at the largest text as a sentence, with nothing over it', async () => {
    Object.assign(device, { low: true, scale: 3.571, pair: 900, seen: 130 });
    open('resend');
    const charge = () => [...there(`${REVIEW}.charge`).children].map((one) => one.textContent);
    expect(charge().slice(-3)).toEqual(['Text cost:', '1', 'credit']);
    const measured = there(REVIEW).dataset.room;
    press(by('whatsapp'));
    await wait(COUNTED_MS);
    press(by('sms'));
    await wait(COUNTED_MS);

    expect(charge()).toEqual([]);
    expect(words(`${REVIEW}.charge`)).toMatch(/^WhatsApp/u);
    expect([measured, there(REVIEW).dataset.room]).toEqual(['84', '96']);
  });

  it('ends the card with them where too little of the page would stay clear', () => {
    device.low = true;
    open('resend');
    const card = there(`${REVIEW}.card`);

    expect([SEND, `${REVIEW}.change`].map((one) => card.contains(there(one)))).toEqual([
      true,
      true,
    ]);
  });

  it('puts the way to a resend after the list’s last row there, before When it goes', () => {
    const places = () => {
      const way = there(`${RECEIPT}.resend`);
      const page = there(RECEIPT);

      return [page.contains(way), (page.textContent ?? '').indexOf('Review resend options')];
    };
    open('who-several');
    expect(places()).toEqual([false, -1]);
    device.low = true;
    open('who-written');
    open('who-several');
    const [inside, at = -1] = places() as [boolean, number];

    expect(inside).toBe(true);
    expect(at).toBeGreaterThan(there(RECEIPT).textContent?.lastIndexOf('André Moreau') ?? 0);
    expect(at).toBeLessThan(there(RECEIPT).textContent?.lastIndexOf('When it goes') ?? 0);
  });

  it('keeps a channel nobody is told without, says why by its value, and takes focus', async () => {
    open('resend-email-alone');
    const why = 'Keep Email selected to reach this guest. To switch, select SMS first.';
    const email = there(by('email')) as HTMLButtonElement;
    expect([email.disabled, email.getAttribute('aria-valuetext')]).toEqual([false, why]);
    expect(there(`${REVIEW}.held`).dataset.unheard).toBe('true');
    press(by('email'));
    await wait(COUNTED_MS);
    expect([email.ariaChecked, device.said]).toEqual(['true', []]);
    press(by('sms'));
    await wait(COUNTED_MS);

    expect([email.getAttribute('aria-valuetext'), find(`${REVIEW}.held`)]).toEqual([null, null]);
    press(by('email'));
    await wait(COUNTED_MS);
    expect(email.ariaChecked).toBe('false');
  });

  it('says with Send whom it goes to, that it cannot be undone and the charge', () => {
    open('resend-one-guest');

    expect(there(SEND).getAttribute('aria-valuetext')).toBe(
      'To Alhaji Musa Bello. Sending to 1 person cannot be undone. Text cost: 1 credit'.replace(
        'To ',
        'To\u00a0',
      ),
    );
  });

  it('refuses the rest of a double tap on the way in, which Send has taken the place of', async () => {
    open('who-several');
    press(`${RECEIPT}.resend`);
    await wait(100);
    tap(SEND);
    await wait(SAVED_MS);
    expect([find(REVIEW) != null, device.said]).toEqual([true, []]);
  });

  it('gives the rest of the names on See all, and goes back with nothing sent', () => {
    open('resend-by-email');
    const names = () => words(`${REVIEW}.card`).match(/ · No email/gu)?.length;
    expect(names()).toBe(2);
    press(`${REVIEW}.all`);
    expect(names()).toBe(3);
    press(`${REVIEW}.change`);

    expect([find(REVIEW), inSight(RECEIPT), device.said]).toEqual([null, true, []]);
  });
});
