// @vitest-environment jsdom
import { type ReactNode, type Ref, act, createRef, useImperativeHandle } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { CalendarLayer } from './CalendarLayer.tsx';
import { MonthGrid, type MonthHandle } from './CalendarMonth.tsx';
import { speechIn } from './calendarSpeech.ts';
import type { WeekPlan } from './weekRules.ts';

interface Scrolled {
  onLayout: (event: object) => void;
  onContentSizeChange: (width: number, height: number) => void;
  onScroll: (event: object) => void;
}
const held = vi.hoisted(() => ({ list: null as unknown }));

vi.mock('react-native', () => {
  const Plain = ({ children }: { children?: ReactNode }) => <div>{children}</div>;

  return {
    Animated: {
      View: Plain,
      Value: class {
        setValue() {}
        interpolate() {
          return 0;
        }
      },
    },
    Platform: { OS: 'ios' },
    Pressable: ({ children, testID }: { children?: ReactNode; testID?: string }) => (
      <button type="button" data-testid={testID}>
        {typeof children === 'function' ? null : children}
      </button>
    ),
    ScrollView: ({
      ref,
      children,
      ...on
    }: Scrolled & { ref: Ref<object>; children: ReactNode }) => {
      useImperativeHandle(ref, () => ({ scrollTo: () => undefined }));
      held.list = on;

      return <div>{children}</div>;
    },
    StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
    View: Plain,
  };
});
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 20 }),
}));
vi.mock('../../components/intoView.ts', () => ({ bringIntoView: () => undefined }));
vi.mock('../../components/settingsShell.ts', () => ({ useShellLayout: () => 'landscape' }));
vi.mock('../../components/useSystemBack.ts', () => ({ useSystemBack: () => undefined }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => false }));
vi.mock('../Behind.tsx', () => ({
  Behind: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({ KitMark: () => null, LOOK: {} }));
vi.mock('../layerHooks.ts', () => ({
  useArrival: () => null,
  usePullToClose: () => ({}),
  useRise: () => 0,
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({ Words: () => null, useStacked: () => false }));
vi.mock('../WholeLine.tsx', () => ({ Wording: () => null }));
vi.mock('../writeToGuests/WriteLayer.tsx', () => ({
  Handle: () => null,
  StayingBar: () => null,
  useWholeWindow: () => ({ width: 1194, height: 834 }),
}));
vi.mock('./CalendarMarks.tsx', () => ({ Fixed: () => null, unheard: {} }));
vi.mock('./CalendarParts.tsx', () => ({ CloseButton: () => null, DOUBLED: 2 }));
vi.mock('./CalendarWeek.tsx', () => ({ WaitingWeek: () => null, Week: () => null }));

const list = () => held.list as Scrolled;
const box = document.createElement('div');
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

const ROOM = { nativeEvent: { layout: { y: 60, height: 688 } } };
const more = () => box.querySelector('[data-testid="calendar.moreBelow"]') != null;
const openLayer = () =>
  act(() =>
    root.render(
      <CalendarLayer title="Subscribe" speech={speechIn('en')} onClose={vi.fn()} testID="feed">
        {null}
      </CalendarLayer>,
    ),
  );

it.each([
  ['its words first', (on: Scrolled) => [on.onContentSizeChange(0, 758), on.onLayout(ROOM)]],
  ['its room first', (on: Scrolled) => [on.onLayout(ROOM), on.onContentSizeChange(0, 758)]],
])('says there is more below before anything is scrolled, told of %s', (_, tell) => {
  openLayer();
  act(() => void tell(list()));
  expect(more()).toBe(true);

  act(() =>
    list().onScroll({
      nativeEvent: {
        contentOffset: { y: 70 },
        contentSize: { height: 758 },
        layoutMeasurement: { height: 688 },
      },
    }),
  );
  expect(more()).toBe(false);
});

it('says nothing of more below where all of it fits', () => {
  openLayer();
  act(() => {
    list().onContentSizeChange(0, 682);
    list().onLayout({ nativeEvent: { layout: { y: 60, height: 682 } } });
  });
  expect(more()).toBe(false);
});

it('keeps its month when a browser tells of a scroll after the month has gone', () => {
  const seen = vi.fn();
  const plans = ['2024-10-07', '2024-10-14', '2024-10-21'].map(
    (start) => ({ start, height: 60, cells: [] }) as unknown as WeekPlan,
  );
  act(() =>
    root.render(
      <MonthGrid
        ref={createRef<MonthHandle>()}
        {...{ plans, from: 2, firstDay: 1, now: new Date(0), today: '2026-10-24', open: null }}
        skin={{ look: { number: 20 }, wide: false, big: false } as never}
        speech={speechIn('en')}
        onDay={vi.fn()}
        onSeen={seen}
      />,
    ),
  );
  const { onScroll } = list();
  const to = (y: number) => onScroll({ nativeEvent: { contentOffset: { y } } });
  act(() => to(60));
  expect(seen).toHaveBeenLastCalledWith(1, 1);

  act(() => root.render(null));
  seen.mockClear();
  act(() => to(0));
  expect(seen).not.toHaveBeenCalled();
});
