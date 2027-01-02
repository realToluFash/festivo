// @vitest-environment jsdom
import { act } from 'react';
import type { ViewInstance } from 'react-native';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { focusedField } from '../../components/focusedField.ts';
import { ScreenScroll, type ScreenScrollView } from '../../components/Screen.tsx';
import { Shown, TypedBox } from './RequiredParts.tsx';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const keys = vi.hoisted(() => ({ top: null as number | null }));

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('../../components/Screen.tsx', async () => ({
  ...(await drawn()).SCREEN,
  bothRefs: (held: { current: unknown }, ref: { current: unknown }) => (view: unknown) => {
    held.current = view;
    ref.current = view;
  },
}));
vi.mock('../../components/keyboardWatch.ts', () => ({ keyboardTopNow: () => keys.top }));
vi.mock('../../components/EventEdits.tsx', () => ({ SelectBox: () => null }));
vi.mock('../../components/EventNotice.tsx', () => ({ EventNotice: () => null }));
vi.mock('../../components/EventField.tsx', () => ({ EventField: () => null }));
vi.mock('../../components/Field.tsx', () => ({ FocusEdge: () => null }));
vi.mock('../../components/FormLayers.tsx', () => ({
  Legend: () => null,
  SheetBody: () => null,
  SheetLayer: () => null,
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/Text.tsx', () => ({ Text: () => null }));

const SCROLL_TOP = 100;
const resized = new Set<() => void>();
const told: number[] = [];
const scroll = {
  ref: {
    current: {
      getInnerViewRef: () => ({}),
      getNativeScrollRef: () => ({
        measureInWindow: (then: (x: number, y: number, w: number, h: number) => void) =>
          then(0, SCROLL_TOP, 375, 500),
      }),
    },
  },
  origin: { current: 0 },
  resized,
  focusedGroup: new Set([(high: number) => told.push(high)]),
} as unknown as ScreenScrollView;

let host: HTMLElement;
let root: Root;
let tall: number;
const whole = { current: null as ViewInstance | null };

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  keys.top = null;
  tall = 180;
  told.length = 0;
  act(() =>
    root.render(
      <ScreenScroll.Provider value={scroll}>
        <Shown shown={whole}>
          <TypedBox>
            <input />
          </TypedBox>
        </Shown>
      </ScreenScroll.Provider>,
    ),
  );
  Object.assign(whole.current as object, {
    measureLayout: (_in: unknown, then: (x: number, y: number, w: number, h: number) => void) =>
      then(0, 0, 375, tall),
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const input = () => host.querySelector('input') as HTMLInputElement;
const box = () => input().parentElement as unknown as ViewInstance;
const keysTo = (top: number | null) => {
  keys.top = top;
  resized.forEach((again) => again());
};

describe('the field typed in, above the keys', () => {
  it('is kept whole where it fits', () => {
    keys.top = SCROLL_TOP + tall;
    act(() => input().focus());

    expect(focusedField()).toBe(whole.current);
  });

  it('is its box alone where it does not fit, and the page is told how tall all of it is', () => {
    keys.top = SCROLL_TOP + tall - 1;
    act(() => input().focus());

    expect(focusedField()).toBe(box());
    expect(told).toEqual([tall]);
  });

  it('is chosen again as the room changes', () => {
    act(() => input().focus());
    expect(focusedField()).toBe(whole.current);

    keysTo(SCROLL_TOP + 100);
    expect(focusedField()).toBe(box());

    keysTo(null);
    expect(focusedField()).toBe(whole.current);
  });

  it('is let go as focus leaves, and the room changing then takes nothing', () => {
    act(() => input().focus());
    act(() => input().blur());
    told.length = 0;
    keysTo(SCROLL_TOP + 100);

    expect(focusedField()).toBeNull();
    expect(told).toEqual([]);
  });

  it('is let go as the form closes', () => {
    act(() => input().focus());
    act(() => root.render(null));

    expect(focusedField()).toBeNull();
  });
});
