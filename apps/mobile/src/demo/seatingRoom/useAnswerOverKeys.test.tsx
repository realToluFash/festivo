// @vitest-environment jsdom
import { act, useImperativeHandle } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { FlatList, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useAnswerOverKeys } from './useAnswerOverKeys.ts';

vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => false }));
const up = vi.hoisted(() => ({ keys: 0 }));
vi.mock('../../components/keyboardWatch.ts', () => ({
  useKeyboardTopAhead: () => 838 - up.keys,
}));
vi.mock('../phoneFoot.tsx', () => ({ bandOf: (view: unknown) => view }));

interface Seen {
  kind: string | null;
  keys: number;
  /** The answer in what the list scrolls. */
  row: readonly [number, number];
}
const NOBODY: Seen = { kind: 'nobody.false', keys: 440, row: [138, 293] };
const FOUND: Seen = { kind: 'found.true', keys: 440, row: [138, 199] };
const LONGER: Seen = { kind: 'longer.true', keys: 440, row: [138, 239] };
const LIST_TOP = 218;

const list = { scrollToOffset: vi.fn() };
const listAt = { current: list as unknown as FlatList };
const now = { current: null as unknown as ReturnType<typeof useAnswerOverKeys> };
let root: Root;
let offset = 0;

function Panel({ kind, row }: Seen) {
  const brought = useAnswerOverKeys(
    listAt,
    kind,
    620,
    kind === NOBODY.kind ? 20 : 7,
    kind !== NOBODY.kind,
  );
  const { frame, head, more, heading, answer } = brought;
  useImperativeHandle(now, () => brought);
  const band = ([top, bottom]: readonly [number, number]) => ({ top, bottom }) as never;
  const place = (at: { current: unknown }, to: unknown) => () => {
    at.current = to;
  };

  return (
    <>
      <i ref={place(frame, band([LIST_TOP, LIST_TOP + 620]))} />
      <i ref={place(head, band([0, 56]))} />
      <i ref={place(more, band([44, 56]))} />
      <i ref={place(heading, band([LIST_TOP - offset + 97, LIST_TOP - offset + 138]))} />
      <i ref={place(answer, band([LIST_TOP - offset + row[0], LIST_TOP - offset + row[1]]))} />
    </>
  );
}

const draw = (seen: Seen) => {
  up.keys = seen.keys;
  act(() => root.render(<Panel {...seen} />));
  act(() => vi.advanceTimersByTime(100));
};
const scrolled = (to: number) =>
  now.current.scrolls.onScroll({
    nativeEvent: { contentOffset: { x: 0, y: to } },
  } as NativeSyntheticEvent<NativeScrollEvent>);
const rests = () =>
  list.scrollToOffset.mock.calls.map(([to]) => {
    offset = (to as { offset: number }).offset;
    scrolled(offset);
    return offset;
  });

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  list.scrollToOffset.mockClear();
  offset = 0;
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('brings the answer over the keys as a search falls to nobody, and those included after it', () => {
  draw({ ...NOBODY, kind: null });
  expect(rests()).toEqual([]);
  draw(NOBODY);
  expect(rests()).toEqual([101]);
  expect(now.current.rest.holds).toBe(true);
  draw(FOUND);
  expect(rests()).toEqual([101, 44]);
  expect(now.current.rest.holds).toBe(false);
});

it('brings the next one found whole as the search goes on, from its heading', () => {
  draw(FOUND);
  expect(rests()).toEqual([44]);
  draw(LONGER);
  expect(rests()).toEqual([44, 97]);
});

it('works it out again as the keys change height, and goes back to the top as they go', () => {
  draw(NOBODY);
  expect(rests()).toEqual([101]);
  draw({ ...NOBODY, keys: 415 });
  expect(rests()).toEqual([101, 82]);
  draw({ ...NOBODY, keys: 0, kind: null });
  expect(rests()).toEqual([101, 82, 0]);
});

it('leaves a list its reader has moved', () => {
  draw(NOBODY);
  expect(rests()).toEqual([101]);
  act(() => now.current.scrolls.onScrollBeginDrag());
  draw({ ...NOBODY, kind: null });
  expect(rests()).toEqual([101]);
});
