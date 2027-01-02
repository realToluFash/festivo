// @vitest-environment jsdom
import { type ReactNode, act, createRef } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NextPage } from './NextPage.tsx';
import type { NextActs } from './nextActs.ts';
import { type Now, undoOver } from './nextNow.ts';
import { type StateKey, startOf } from './nextStates.ts';
import { usePress } from './PressZone.tsx';
import { SETTLE_MS } from './settle.ts';

const shell = vi.hoisted(() => ({ layout: 'phone' }));
const pressed = vi.hoisted(() => vi.fn());

function Part({ name }: { name: string }) {
  const press = usePress();

  return <button type="button" data-testid={name} onClick={() => press(() => pressed(name))} />;
}

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  useWindowDimensions: () => ({ width: 400, height: 800 }),
  View: ({
    children,
    onPointerDown,
    onPointerUp,
    onTouchStart,
  }: {
    children?: ReactNode;
    onPointerDown?: () => void;
    onPointerUp?: () => void;
    onTouchStart?: () => void;
  }) => <div {...{ onPointerDown, onPointerUp, onTouchStart }}>{children}</div>,
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
vi.mock('../../components/settingsShell.ts', () => ({ useShellLayout: () => shell.layout }));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 62, tabBarFoot: () => 12 }));
vi.mock('../Behind.tsx', () => ({
  Behind: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../underKeys.ts', () => ({ useStepsAsideForKeys: () => false }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({ Words: () => null }));
vi.mock('../writeToGuests/WriteSpeech.tsx', () => ({
  useSpeech: () => ({ t: (key: string) => key }),
}));
vi.mock('./nextWords.ts', () => ({ storyWords: () => ({ noTray: '' }) }));
vi.mock('./NextKit.tsx', () => ({ INK2: '', useLanding: () => () => undefined }));
vi.mock('./NextList.tsx', () => ({
  NextList: ({ children, testID }: { children: ReactNode; testID: string }) => (
    <section data-testid={testID}>{children}</section>
  ),
  StaysAtTop: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./NextFoot.tsx', () => ({
  ServiceTabBar: () => null,
  UndoLine: () => <Part name="undo" />,
}));
vi.mock('./NextHead.tsx', () => ({
  DidNotLoad: () => null,
  HeadNotices: () => null,
  NoAccess: () => null,
  NoSection: () => null,
  NothingToServe: () => null,
  Opening: () => null,
  PageHead: () => null,
  ToldNotice: ({ now }: { now: Now }) => now.told != null && <p data-testid="told" />,
  TopLine: () => null,
}));
vi.mock('./NextCards.tsx', () => ({
  AskCard: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  GivenCard: () => null,
  HeldCard: () => null,
  KitchenCard: () => null,
  OfferCard: () => null,
  RequestCard: () => <Part name="request" />,
  StillWaitingCard: () => <Part name="still" />,
}));
vi.mock('./TrayCard.tsx', () => ({ TrayCard: () => <Part name="tray" /> }));
vi.mock('./AskPage.tsx', () => ({
  AskGuests: () => <Part name="answer" />,
  AskHead: () => null,
  AskInPlace: () => <Part name="answer" />,
  AskIntro: () => null,
  askedItem: () => '',
}));

const UNDER_THE_LINE = 790;
const OVER_IT = 100;
const LEFT_LIST = 200;
const RIGHT_PANE = 700;
let host: HTMLElement;
let root: Root;

const show = (now: Now) =>
  act(() =>
    root.render(
      <NextPage
        {...{ now }}
        event=""
        reading="read"
        lost={null}
        moved={null}
        acts={{} as NextActs}
        control={null}
        list={createRef()}
      />,
    ),
  );
const part = (name: string) => host.querySelector(`[data-testid="${name}"]`);
const tap = (name: string, pageY: number, pageX = RIGHT_PANE) => {
  for (const type of ['pointerdown', 'touchstart', 'pointerup', 'click'])
    act(() => {
      const event = new MouseEvent(type, { bubbles: true });
      Object.defineProperty(event, 'pageY', { value: pageY });
      Object.defineProperty(event, 'pageX', { value: pageX });
      part(name)?.dispatchEvent(event);
    });
};
/** The page once the state has stood a while, and its Undo line has just gone. */
const lineGoes = (now: Now) => {
  show(now);
  vi.advanceTimersByTime(5000);
  show(undoOver(now));
};
/** A question opened with the tray's last step still to be taken back. */
const asking = (): Now => ({
  ...startOf('ask').now,
  undo: { step: 1, done: { kind: 'takeToTable', table: '' }, until: '' },
});

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
  pressed.mockClear();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('where the Undo line was', () => {
  it.each(['phone', 'landscape', 'portrait'])(
    'an answer takes no press for half a second on %s',
    (layout) => {
      shell.layout = layout;
      lineGoes(asking());
      vi.advanceTimersByTime(SETTLE_MS - 1);
      tap('answer', UNDER_THE_LINE);
      expect(pressed).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1);
      tap('answer', UNDER_THE_LINE);
      expect(pressed).toHaveBeenCalledExactlyOnceWith('answer');
    },
  );

  it('an answer higher up takes a press at once', () => {
    shell.layout = 'phone';
    lineGoes(asking());
    tap('answer', OVER_IT);

    expect(pressed).toHaveBeenCalledExactlyOnceWith('answer');
  });

  it.each(['phone', 'portrait'])('a request takes no press on %s', (layout) => {
    shell.layout = layout;
    lineGoes(startOf('after').now);
    tap('request', UNDER_THE_LINE);

    expect(pressed).not.toHaveBeenCalled();
  });

  it('the list beside it takes every press, and its own side does not', () => {
    shell.layout = 'landscape';
    lineGoes(startOf('after').now);
    tap('still', UNDER_THE_LINE);
    expect(pressed).not.toHaveBeenCalled();

    tap('request', UNDER_THE_LINE);
    expect(pressed).toHaveBeenCalledExactlyOnceWith('request');
  });
});

describe('Undo, just after the step it takes back', () => {
  const LAYOUTS = ['phone', 'landscape', 'portrait'];
  /** A plate served by a press there, and the line that tells of it. */
  const serves = (pageY: number, pageX?: number) => {
    const before = { ...asking(), ask: null, undo: null };
    show(before);
    vi.advanceTimersByTime(5000);
    tap('tray', pageY, pageX);
    show({ ...asking(), ask: null, changes: before.changes + 1, moves: before.moves + 1 });
    pressed.mockClear();
  };

  it.each(LAYOUTS)('takes a fresh press at once on %s', (layout) => {
    shell.layout = layout;
    serves(OVER_IT);
    tap('undo', UNDER_THE_LINE);

    expect(pressed).toHaveBeenCalledExactlyOnceWith('undo');
  });

  it('takes a fresh press at once after one as low in the list beside it', () => {
    shell.layout = 'landscape';
    serves(UNDER_THE_LINE, LEFT_LIST);
    vi.advanceTimersByTime(SETTLE_MS - 1);
    tap('undo', UNDER_THE_LINE);

    expect(pressed).toHaveBeenCalledExactlyOnceWith('undo');
  });

  it.each(LAYOUTS)('is not the second press of two where the line came up on %s', (layout) => {
    shell.layout = layout;
    serves(UNDER_THE_LINE);
    vi.advanceTimersByTime(SETTLE_MS - 1);
    tap('undo', UNDER_THE_LINE);
    expect(pressed).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    tap('undo', UNDER_THE_LINE);
    expect(pressed).toHaveBeenCalledExactlyOnceWith('undo');
  });
});

it.each(['phone', 'landscape', 'portrait'])(
  'keeps a question to be closed once the floor lead has chosen for the last guest in it, on %s',
  (layout) => {
    shell.layout = layout;
    show(startOf('last-answer').now);

    expect(part('answer')).not.toBeNull();
  },
);

describe('what a guest is getting, once their question has closed', () => {
  const told = startOf('last-answer-late').now.told;

  it.each(['last-answer-late', 'start', 'nothing'] satisfies StateKey[])(
    'stands on the side the question was on, with %s beside it',
    (state) => {
      shell.layout = 'landscape';
      show({ ...startOf(state).now, told });

      expect(part('next.pane')?.querySelector('[data-testid="told"]')).not.toBeNull();
      expect(part('next.list')?.querySelector('[data-testid="told"]')).toBeNull();
    },
  );
});
