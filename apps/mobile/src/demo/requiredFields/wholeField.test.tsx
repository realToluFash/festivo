// @vitest-environment jsdom
import { act } from 'react';
import type { ViewInstance } from 'react-native';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ScreenScroll, type ScreenScrollView } from '../../components/Screen.tsx';
import { BringRefused, type Refusal } from './wholeField.tsx';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const keys = vi.hoisted(() => ({ top: null as number | null }));

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('../../components/Screen.tsx', async () => ({
  ...(await drawn()).SCREEN,
  bothRefs: () => () => undefined,
}));
vi.mock('../../components/keyboardWatch.ts', () => ({ keyboardTopNow: () => keys.top }));

const SHOWN = 500;
const offset = { current: 0 };
const wentTo: number[] = [];
const resized = new Set<() => void>();
const scroll = {
  ref: {
    current: {
      getInnerViewRef: () => ({}),
      getNativeScrollRef: () => ({
        measureInWindow: (then: (x: number, y: number, w: number, h: number) => void) =>
          then(0, 0, 375, SHOWN),
      }),
      scrollTo: ({ y }: { y: number }) => {
        wentTo.push(y);
        offset.current = y;
      },
    },
  },
  origin: { current: 0 },
  offset,
  resized,
} as unknown as ScreenScrollView;

const placedAt = (y: number, height: number) => ({
  current: {
    measureLayout: (_in: unknown, then: (x: number, y: number, w: number, h: number) => void) =>
      then(0, y, 375, height),
  } as unknown as ViewInstance,
});
const summary = placedAt(16, 70);

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  keys.top = null;
  wentTo.length = 0;
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function refuse(refusal: Partial<Refusal>, from: number, lifted = from, after = 1000) {
  offset.current = from;
  act(() =>
    root.render(
      <ScreenScroll.Provider value={scroll}>
        <BringRefused
          refusal={{
            shown: placedAt(360, 110),
            summary,
            closing: true,
            settled: () => undefined,
            ...refusal,
          }}
        />
      </ScreenScroll.Provider>,
    ),
  );
  offset.current = lifted;
  act(() => vi.advanceTimersByTime(after));
}

describe('a refused field brought into sight', () => {
  it('comes with the summary where both fit', () => {
    refuse({}, 900);
    expect(wentTo).toEqual([4]);
  });

  it('comes alone, clear of a faded foot that leaves no room for both', () => {
    refuse({ faded: 64 }, 900);
    expect(wentTo).toEqual([348]);
  });

  it('has the foot back once the keys are up, since nothing fades over them', () => {
    keys.top = SHOWN;
    refuse({ faded: 64 }, 900);
    expect(wentTo).toEqual([4]);
  });

  it('goes back to where the form was pressed, when the keys’ lift took it from there', () => {
    refuse({}, 0, 45);
    expect(wentTo).toEqual([0]);
  });

  it('goes back again once the page stops resizing under the keys', () => {
    refuse({}, 0, 0, 300);
    resized.forEach((again) => again());
    act(() => vi.advanceTimersByTime(300));
    offset.current = 61;
    expect(wentTo).toEqual([]);

    act(() => vi.advanceTimersByTime(300));
    expect(wentTo).toEqual([0]);
  });

  it('leaves the page alone once it has settled', () => {
    refuse({}, 0);
    offset.current = 61;
    resized.forEach((again) => again());
    act(() => vi.advanceTimersByTime(1000));
    expect(wentTo).toEqual([]);
  });
});
