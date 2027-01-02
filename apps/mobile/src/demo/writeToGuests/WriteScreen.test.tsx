// @vitest-environment jsdom
import {
  act,
  type ComponentProps,
  type ReactNode,
  type Ref,
  useImperativeHandle,
  useLayoutEffect,
} from 'react';
import { type LayoutChangeEvent, Platform } from 'react-native';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import type { WhoReached } from '../automaticMessages/AutomaticWho.tsx';
import type { Composer } from './WriteComposer.tsx';
import type { WriteFrame } from './WriteFrame.tsx';
import { CHECK_MS, REPLY_MS, WriteScreen } from './WriteScreen.tsx';
import type { MessagesList } from './WriteList.tsx';
import type { MessagePage } from './WriteMessage.tsx';
import { CLOSED_SECONDS, OPEN_SECONDS } from './sendAttempt.ts';
import type { Act, Flow } from './writeFlow.ts';
import type { StateKey } from './writeStates.ts';

interface ScrollProps {
  children?: ReactNode;
  ref?: Ref<unknown>;
  testID?: string;
  onContentSizeChange?: (width: number, height: number) => void;
  onTouchStart?: () => void;
}

const DETAIL = 'demo.write.detail';
const seen = vi.hoisted(() => ({
  toEnd: 0,
  detail: null as ScrollProps | null,
  box: null as ComponentProps<typeof Composer> | null,
  paneLaid: undefined as ((event: LayoutChangeEvent) => void) | undefined,
  layout: 'phone',
  heard: [] as string[],
  retry: () => undefined as void,
  watched: undefined as ComponentProps<typeof WriteFrame>['watched'],
  window: { width: 375, height: 667, fontScale: 1 },
}));

const { Drawn, Scroller } = vi.hoisted(() => {
  function Drawn({
    children,
    testID,
    onLayout,
  }: {
    children?: ReactNode;
    testID?: string;
    onLayout?: (event: LayoutChangeEvent) => void;
  }) {
    useLayoutEffect(() => {
      if (testID === 'demo.write.pane') seen.paneLaid = onLayout;
    });

    return <div data-testid={testID}>{children}</div>;
  }
  function Scroller({ ref, ...props }: ScrollProps) {
    useLayoutEffect(() => {
      if (props.testID === 'demo.write.detail') seen.detail = props;
    });
    useImperativeHandle(ref, () => ({
      scrollToEnd: () => {
        seen.toEnd += 1;
      },
      scrollTo: () => undefined,
    }));

    return <div data-testid={props.testID}>{props.children}</div>;
  }

  return { Drawn, Scroller };
});

vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('react-native', () => ({
  Animated: {
    Value: class {
      setValue() {}
    },
    View: Drawn,
  },
  Dimensions: { get: () => seen.window },
  Keyboard: { isVisible: () => false },
  Platform: { OS: 'ios' },
  Pressable: Drawn,
  ScrollView: Scroller,
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  TextInput: { State: { currentlyFocusedInput: () => null } },
  View: Drawn,
  useWindowDimensions: () => seen.window,
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('../../components/ReadOut.tsx', () => ({
  readOut: (words: string) => seen.heard.push(words),
  sayThenMove: (words: string, move: () => void) => {
    seen.heard.push(words);
    move();
  },
}));
vi.mock('../../components/Screen.tsx', async () => {
  const { createContext } = await import('react');

  return { SETTLED_MS: 0, ScreenScroll: createContext(null), useWindowOrigin: () => 0 };
});
vi.mock('../../components/keyboardWatch.ts', () => ({
  putKeysAway: () => undefined,
  useKeysUp: () => false,
  useWindowKeysCover: () => 0,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: vi.fn(),
  useScreenReaderOn: () => false,
}));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: seen.layout, tell: () => undefined }),
  useShellLayout: () => seen.layout,
}));
vi.mock('../../components/Text.tsx', async () => {
  const { createContext } = await import('react');

  return { TitleCap: createContext(null) };
});
vi.mock('../../components/useSystemBack.ts', () => ({ useSystemBack: () => undefined }));
vi.mock('../../layout/useLayout.ts', () => ({ useSideListWidth: () => 330 }));
vi.mock('../automaticMessages/AutomaticPane.tsx', () => ({
  AutomaticLayers: () => null,
  AutomaticPane: () => null,
}));
vi.mock('../automaticMessages/AutomaticSummary.tsx', () => ({ AutomaticSummary: () => null }));
vi.mock('../automaticMessages/AutomaticWho.tsx', () => ({
  WhoReached: ({ automatic, page, onMessage }: ComponentProps<typeof WhoReached>) => (
    <>
      <p data-testid="report">{`${page.title}, ${page.reached}`}</p>
      <button
        data-testid="tell"
        onClick={() => {
          const guest = page.groups[0]?.guests[0]?.id ?? '';
          automatic.act({ do: 'who', act: { do: 'press', pressed: 'tell', guest } });
        }}
      />
      <button data-testid="toMessage" onClick={onMessage} />
    </>
  ),
}));
vi.mock('../automaticMessages/AutomaticWhoFoot.tsx', () => ({
  useWhoFoot: () => ({ room: 0, foot: null }),
}));
vi.mock('../events/Route.tsx', () => ({ EventsShell: Drawn }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({ LOOK: {} }));
vi.mock('../layerHooks.ts', () => ({
  TURNED_MS: 0,
  hiddenBehind: () => ({}),
  useLayerScroll: (_scroll: unknown, { onTouched }: { onTouched: () => void }) => ({
    offset: { current: 0 },
    screenScroll: null,
    hold: () => undefined,
    laidOut: () => undefined,
    resized: () => undefined,
    handlers: { onTouchStart: onTouched },
  }),
  usePullToClose: () => ({}),
  useRise: () => 0,
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({ useStacked: () => false }));
vi.mock('../overviewStages/overviewStagesSample.ts', () => ({
  TOLD: { setup: { now: 0 }, planning: { now: 0 } },
  VIEWER_LOOKING: {},
  shownSample: () => ({}),
}));
vi.mock('./WriteFrame.tsx', () => ({
  WriteFrame: ({
    onRetry,
    watched,
    children,
  }: Required<Pick<ComponentProps<typeof WriteFrame>, 'onRetry' | 'watched' | 'children'>>) => {
    useLayoutEffect(() => {
      if (onRetry != null) seen.retry = onRetry;
      seen.watched = watched;
    });

    return children;
  },
  useFoot: () => 90,
  useGutter: () => 20,
}));
vi.mock('./WriteCheck.tsx', () => ({
  CheckSheet: ({ flow, act: go }: { flow: Flow; act: (one: Act) => void }) => (
    <>
      <p data-testid="attempt">{flow.attempt?.state}</p>
      <button
        data-testid="send"
        onClick={() => go({ do: 'confirm', at: '2026-10-24T08:41:00Z', without: null })}
      />
      <button data-testid="status" onClick={() => go({ do: 'checkStatus' })} />
      <button data-testid="leave" onClick={() => go({ do: 'edit' })} />
    </>
  ),
}));
vi.mock('./WriteMessage.tsx', () => ({
  MessagePage: ({
    message,
    act: go,
    whoRef,
    onWho,
  }: Pick<ComponentProps<typeof MessagePage>, 'message' | 'act' | 'whoRef' | 'onWho'>) => (
    <>
      <p data-testid="state">{`${message.state} ${message.waits.length}`}</p>
      <p data-testid="reached">{message.reached}</p>
      <button data-testid="who" ref={whoRef as Ref<never>} onClick={onWho} />
      <button data-testid="sendNow" onClick={() => go({ do: 'sendNow', id: message.id })} />
    </>
  ),
}));
vi.mock('./WriteComposer.tsx', () => ({
  Composer: (props: ComponentProps<typeof Composer>) => {
    useLayoutEffect(() => {
      seen.box = props;
    });

    return <button data-testid="to" ref={props.chipRef as Ref<never>} />;
  },
}));
vi.mock('./WriteField.tsx', () => ({ tokenNames: () => ({}) }));
vi.mock('./WriteGuestsTab.tsx', () => ({ GuestsTab: () => null }));
vi.mock('./WriteInsert.tsx', () => ({ InsertMenu: () => null }));
vi.mock('./WriteList.tsx', () => ({
  MessagesList: ({ flow, acts }: ComponentProps<typeof MessagesList>) => (
    <>
      <p data-testid="rows">
        {flow.drafts.map(({ attempt }) => `${attempt?.state} ${attempt?.tries}`).join()}
      </p>
      <p data-testid="scheduled">{flow.messages.length}</p>
      <button data-testid="row" onClick={() => acts.onDraft(flow.drafts[0]?.id ?? '')} />
      <button data-testid="new" onClick={acts.onNew} />
    </>
  ),
  StartCard: () => null,
}));
vi.mock('./WritePreview.tsx', () => ({ PreviewAs: () => null }));
vi.mock('./WriteQuestion.tsx', () => ({ CancelQuestion: () => null, LeaveQuestion: () => null }));
vi.mock('./WriteQueue.tsx', () => ({ WaitingPage: () => null }));
vi.mock('./WriteToast.tsx', () => ({ BackInTheBox: () => null }));
vi.mock('./WriteTo.tsx', () => ({ ToPicker: () => null }));
vi.mock('./WriteNoAccess.tsx', () => ({ NoAccess: () => <p data-testid="noAccess" /> }));
vi.mock('./WriteWhen.tsx', () => ({
  WhenSheet: ({ act: go, opensAt }: { act: (one: Act) => void; opensAt: string }) => (
    <button data-testid="schedule" onClick={() => go({ do: 'schedule', goesAt: opensAt })} />
  ),
}));

let host: HTMLElement;
let root: Root;

const find = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
const press = (testID: string) => act(() => find(testID)?.click());
const open = (state: StateKey) =>
  act(() => root.render(<WriteScreen key={state} state={state} language="en" />));
const touch = () => act(() => seen.detail?.onTouchStart?.());
const laidOutAnew = () => {
  const before = seen.toEnd;
  act(() => seen.detail?.onContentSizeChange?.(375, 900));

  return seen.toEnd - before;
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  seen.toEnd = 0;
  Object.assign(seen, { detail: null, box: null, paneLaid: undefined, layout: 'phone', heard: [] });
  vi.mocked(moveScreenReaderFocus).mockClear();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  Object.assign(Platform, { OS: 'ios' });
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a scheduled message sent with Send now', () => {
  it('goes to its end as it counts down, and again with its texts waiting', () => {
    open('scheduled-paid');
    expect(find(DETAIL)).not.toBeNull();
    expect([find('state')?.textContent, laidOutAnew(), seen.toEnd]).toEqual(['scheduled 0', 0, 0]);

    touch();
    press('sendNow');
    press('send');
    expect(find('state')?.textContent).toBe('counting 0');
    expect(seen.toEnd).toBe(1);
    expect(laidOutAnew()).toBe(1);

    for (let second = 0; second < 10; second += 1) act(() => vi.advanceTimersByTime(1000));
    expect(find('state')?.textContent).toBe('sent 52');
    expect(laidOutAnew()).toBe(1);
  });

  it('stays where it has been scrolled to by hand', () => {
    open('scheduled-paid');
    press('sendNow');
    press('send');
    touch();

    expect(laidOutAnew()).toBe(0);
  });
});

describe.each(['phone', 'landscape'])('who a message reached, on %s', (layout) => {
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  const sentOne = () => {
    seen.layout = layout;
    open('counting');
    for (let second = 0; second < 10; second += 1) wait(1000);
    press('who');
  };

  it('opens over the message, and goes back to it where it was', () => {
    sentOne();
    expect(find('report')?.textContent).toBe('Shuttle times, Reached 63 of 64');
    expect(find('state')?.textContent).toBe('sent 0');
    vi.mocked(moveScreenReaderFocus).mockClear();
    press('toMessage');
    wait(1000);

    expect(find('report')).toBeNull();
    expect(find('reached')?.textContent).toBe('63');
    expect(vi.mocked(moveScreenReaderFocus).mock.calls).toEqual([[find('who')]]);
  });

  it('leaves the message with what was done there, also with the page left at once', () => {
    sentOne();
    press('tell');
    press('toMessage');
    wait(2000);

    expect(find('reached')?.textContent).toBe('64');
    press('who');
    expect(find('report')?.textContent).toBe('Shuttle times, Reached 64 of 64');
  });
});

describe('how tall the box may be beside the list', () => {
  const laid = (height: number) =>
    act(() => seen.paneLaid?.({ nativeEvent: { layout: { height } } } as LayoutChangeEvent));

  it.each([
    ['android', [286, 240]],
    ['ios', [null, null]],
  ])('is as tall as its pane where the box does not follow it down, %s', (OS, most) => {
    Object.assign(Platform, { OS });
    seen.layout = 'landscape';
    open('typing-offline');
    const told = [286, 240].map((height) => {
      laid(height);

      return seen.box?.most;
    });

    expect(told).toEqual(most);
  });
});

describe('a message with the keyboard up', () => {
  const settle = () => act(() => vi.advanceTimersByTime(1000));
  const go = (...acts: Act[]) => act(() => acts.forEach((one) => seen.box?.act(one)));

  it.each(['portrait', 'landscape'])('opens so by its link on an iPad, %s', (layout) => {
    const typing = (state: StateKey) => {
      open(state);

      return seen.box?.typing;
    };
    seen.layout = layout;

    expect((['typing-one', 'typing-offline', 'one-guest'] as const).map(typing)).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('says a guest changed for another once, by going back to To, and nothing for a turn', () => {
    seen.layout = 'portrait';
    open('typing-one');
    settle();
    vi.mocked(moveScreenReaderFocus).mockClear();
    seen.layout = 'landscape';
    open('typing-one');
    settle();
    expect([vi.mocked(moveScreenReaderFocus).mock.calls, seen.heard]).toEqual([[], []]);
    go({ do: 'sheet', sheet: 'to' });
    go({ do: 'write', part: { to: { kind: 'chosen', ids: ['abena-owusu'] } } });
    go({ do: 'sheet', sheet: null });
    settle();

    expect(vi.mocked(moveScreenReaderFocus).mock.calls).toEqual([[find('to')]]);
    expect(seen.heard).toEqual([]);
  });

  const answered = () => act(() => vi.advanceTimersByTime(1200));
  const lost = () => [seen.box?.asOf, seen.box?.retry.busy];
  const still = () => seen.box?.retry.still;

  it('counts again when asked, with the time gone', () => {
    open('typing-offline');
    expect([seen.box?.asOf, seen.box?.flow.refusals]).toEqual([
      '2026-10-23T23:58',
      Number.MAX_SAFE_INTEGER,
    ]);
    act(() => seen.retry());
    expect(lost()).toEqual(['2026-10-23T23:58', true]);
    answered();

    expect([seen.box?.asOf, seen.box?.flow.refusals]).toEqual([null, 0]);
    expect(seen.heard).toEqual([]);
  });

  it('tells the box that focus was on the Try again over the page as a try failed (WG-13)', () => {
    open('typing-still-offline');
    act(() => seen.watched?.held.onFocus());
    act(() => seen.retry());
    answered();

    expect(seen.box?.retry.held).toEqual({ keys: true, reader: false });
  });

  it('says each try that finds no connection once, and keeps the draft and the time (WG-13)', () => {
    open('typing-still-offline');
    const before = seen.box?.flow;
    expect(still()).toBe(false);
    act(() => seen.retry());
    act(() => vi.advanceTimersByTime(1100));
    act(() => seen.retry());
    act(() => vi.advanceTimersByTime(100));
    expect(seen.heard).toEqual(['Still offline']);
    answered();
    expect(seen.heard).toEqual(['Still offline']);
    expect(lost()).toEqual(['2026-10-23T23:58', false]);
    expect(still()).toBe(true);
    act(() => seen.retry());
    expect(still()).toBe(false);
    answered();
    expect(seen.heard).toEqual(['Still offline', 'Still offline']);
    expect(seen.box?.flow).toBe(before);
    act(() => seen.retry());
    answered();

    expect(seen.heard).toHaveLength(2);
    expect(lost()).toEqual([null, false]);
    expect(still()).toBe(false);
    expect(seen.box?.flow.written).toBe(before?.written);
    expect(seen.box?.flow.messages).toBe(before?.messages);
  });
});

describe('a schedule whose reply is lost (sc-219202)', () => {
  const attempt = () => find('attempt')?.textContent;
  const waits = (time: number) => act(() => vi.advanceTimersByTime(time));

  it('says nothing was scheduled until Check status finds that it was', () => {
    open('schedule-lost');
    press('schedule');
    expect([find('schedule') != null, seen.heard]).toEqual([true, []]);
    waits(REPLY_MS);
    expect(attempt()).toBe('unsure');
    press('status');
    expect(attempt()).toBe('looking');
    waits(CHECK_MS);

    expect(find('state')?.textContent).toBe('scheduled 0');
    expect(seen.heard).toEqual(['Scheduled for Sat 31 Oct at 10:00.']);
  });

  it('goes on looking once left, on the clock it began with, and says nothing (D9)', () => {
    open('schedule-unsure');
    press('status');
    waits(CHECK_MS - 500);
    press('leave');
    press('row');
    expect(attempt()).toBe('looking');
    press('leave');
    waits(499);
    expect(find('rows')?.textContent).toBe('looking 0');
    waits(1);

    expect([find('rows')?.textContent, attempt(), seen.heard]).toEqual(['unsure 1', undefined, []]);
  });

  it('finds it scheduled behind a separate draft, which stays open (D9)', () => {
    open('schedule-unsure');
    press('status');
    waits(CHECK_MS);
    press('status');
    press('leave');
    press('new');
    waits(CHECK_MS);

    expect([find('scheduled')?.textContent, seen.box?.flow.page.kind, seen.heard]).toEqual([
      '1',
      'compose',
      [],
    ]);
  });

  it('keeps waiting where a board holds the reply', () => {
    open('schedule-waiting-check');
    waits(10 * REPLY_MS);

    expect(attempt()).toBe('waiting');
  });

  it('shows nothing but the refusal once access is gone', () => {
    open('schedule-no-access');
    press('status');
    waits(CHECK_MS);

    expect([find('noAccess') != null, find('attempt')]).toEqual([true, null]);
  });
});

describe('a Send whose answer comes late (sc-224837)', () => {
  const attempt = () => find('attempt')?.textContent;
  const state = () => find('state')?.textContent;
  const waits = (seconds: number) => act(() => vi.advanceTimersByTime(seconds * 1000));

  it.each([
    ['send', 'slow-send', 'waiting'],
    ['status', 'slow-check', 'looking'],
  ] as const)('shows nothing to cancel until its window is confirmed: %s', (button, key, is) => {
    open(key);
    press(button);
    waits(OPEN_SECONDS - 1);
    expect([attempt(), state(), seen.heard]).toEqual([is, undefined, []]);
    waits(1);

    expect([state(), seen.heard]).toEqual(['counting 0', []]);
  });

  it.each([
    ['send', 'slow-send-sending', 'Message queued. Sending to 64 people now.'],
    ['status', 'slow-check-sending', 'Message queued. Sending to 64 people now.'],
    ['send', 'slow-send-sent', 'Reached 63 of 64'],
    ['status', 'slow-check-sent', 'Reached 63 of 64'],
  ] as const)('says where it is once it is too late: %s, %s', (button, key, words) => {
    open(key);
    press(button);
    waits(CLOSED_SECONDS - 1);
    expect([state(), seen.heard]).toEqual([undefined, []]);
    waits(1);

    expect([state(), seen.heard]).toEqual(['sent 0', [words]]);
  });

  it('keeps the same wait when the check is left, and opens nothing', () => {
    open('slow-send-sent');
    press('send');
    waits(CLOSED_SECONDS - 1);
    press('leave');
    waits(1);

    expect([attempt(), state(), seen.heard]).toEqual([undefined, undefined, []]);
  });
});
