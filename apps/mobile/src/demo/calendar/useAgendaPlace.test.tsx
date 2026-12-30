// @vitest-environment jsdom
import { act, createRef, useLayoutEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Block } from './agendaRules.ts';
import { type AgendaHandle, type AgendaPlace, useAgendaPlace } from './useAgendaPlace.ts';

const focused = vi.hoisted(() => [] as unknown[]);

vi.mock('../../components/intoView.ts', () => ({ SETTLED_MS: 400 }));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: (node: unknown) => focused.push(node),
}));

const NOVEMBER = { year: 2026, month: 11 };
const day = (key: string, opens = false): Block => ({
  kind: 'day',
  key,
  day: key,
  rows: [],
  opens,
  closes: false,
});
const LIST: Block[] = [
  day('2026-10-22', true),
  day('2026-10-24'),
  { kind: 'month', key: 'month-2026-11', month: NOVEMBER },
  day('2026-11-02', true),
  day('2026-11-05'),
];
const PLACES = {
  '2026-10': 0,
  '2026-10-24': 90,
  'month-2026-11': 500,
  '2026-11': 540,
  '2026-11-05': 200,
};

const months: number[] = [];
const went: number[] = [];
const ref = createRef<AgendaHandle>() as { current: AgendaHandle | null };
const leftRef: { current: AgendaPlace | null } = { current: null };
let root: Root;
let list: ReturnType<typeof useAgendaPlace>;

interface Opens {
  blocks?: Block[];
  from?: string | null;
  opening?: boolean;
}

function List({ blocks = LIST, from = null, opening = false }: Opens) {
  const place = useAgendaPlace({
    blocks,
    from,
    focuses: from != null,
    opening,
    onMonth: ({ month }) => months.push(month),
    leftRef,
    ref,
  });
  useLayoutEffect(() => {
    list = place;
  });

  return null;
}

const scrolls = (y: number) =>
  act(() => list.onScroll({ nativeEvent: { contentOffset: { y } } } as never));
const lay = (places: Readonly<Record<string, number>>, content = 2000, room = 400) => {
  for (const [key, y] of Object.entries(places))
    list.onPlaced(key)({ nativeEvent: { layout: { y } } } as never);
  list.onLayout({ nativeEvent: { layout: { height: room } } } as never);
  list.onContentSizeChange(0, content);
  act(() => vi.advanceTimersByTime(1));
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  leftRef.current = null;
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  months.length = 0;
  went.length = 0;
  focused.length = 0;
});

function open(props: Opens = {}) {
  act(() => root.render(<List {...props} />));
  list.scroll.current = {
    scrollTo: ({ y }: { y: number }) => {
      went.push(y);
      scrolls(y);
    },
  } as never;
}

it('opens at its day once it knows where that is, and a screen reader starts there', () => {
  open({ from: '2026-10-24' });
  act(() => list.onHead('2026-10-24', 'Today' as never));
  expect(went).toEqual([]);
  lay(PLACES);
  expect(went).toEqual([90]);
  expect(months).toEqual([]);
  act(() => vi.advanceTimersByTime(400));
  expect(focused).toEqual(['Today']);
});

it('tells the month at the top as the reader scrolls', () => {
  open();
  lay(PLACES);
  scrolls(300);
  scrolls(745);
  expect(months).toEqual([10, 11]);
});

it('keeps the reader’s place when what is over it changes', () => {
  open();
  lay(PLACES);
  scrolls(760);
  lay({ ...PLACES, 'month-2026-11': 460, '2026-11': 500 });
  expect(went).toEqual([720]);
  expect(months).toEqual([11]);
});

it('goes on to the next day when the one at the top is no longer listed', () => {
  open();
  lay(PLACES);
  scrolls(100);
  act(() => root.render(<List blocks={LIST.filter(({ key }) => key !== '2026-10-24')} />));
  lay(PLACES);
  expect(went).toEqual([540]);
});

it('makes room under a short end of the list, so that a day there stands at the top, and takes it back', () => {
  open();
  lay(PLACES, 900);
  act(() => ref.current?.land('2026-11-05', { animated: true, focuses: false }));
  expect([list.tail, went]).toEqual([240, []]);
  lay(PLACES, 1140);
  expect(went).toEqual([740]);
  act(() => list.onScrollBeginDrag());
  scrolls(600);
  act(() => list.onMomentumScrollEnd());
  expect(list.tail).toBe(100);
  act(() => vi.advanceTimersByTime(700));
  scrolls(100);
  act(() => list.onMomentumScrollEnd());
  expect(list.tail).toBe(0);
});

it('opens at a day near its end with what comes before it over it, until a press asks for one', () => {
  open({ from: '2026-11-05', opening: true });
  lay(PLACES, 900);
  expect([list.tail, went]).toEqual([0, [500]]);
  act(() => ref.current?.land('2026-11-05', { animated: true, focuses: false }));
  expect(list.tail).toBe(240);
});

it('does not take its own way to a month for the reader’s', () => {
  open();
  lay(PLACES);
  act(() => ref.current?.land('2026-11-02', { animated: true, focuses: false }));
  expect(went).toEqual([540]);
  scrolls(250);
  expect(months).toEqual([]);
  act(() => vi.advanceTimersByTime(700));
  scrolls(100);
  expect(months).toEqual([10]);
});

it('opens again where the reader had scrolled to, and at what was asked for once a press asks', () => {
  open({ from: '2026-10-24' });
  lay(PLACES);
  act(() => vi.advanceTimersByTime(700));
  scrolls(760);
  went.length = 0;
  focused.length = 0;
  const again = () => {
    act(() => root.unmount());
    root = createRoot(document.createElement('div'));
    open({ from: '2026-10-24' });
    lay(PLACES);
    act(() => vi.advanceTimersByTime(400));
  };
  again();
  expect([went, focused]).toEqual([[760], []]);
  act(() => ref.current?.land('2026-11-02', { animated: true, focuses: false }));
  went.length = 0;
  again();
  expect(went).toEqual([90]);
});
