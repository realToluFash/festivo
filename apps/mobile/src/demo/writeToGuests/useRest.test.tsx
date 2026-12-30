// @vitest-environment jsdom
import { act, useLayoutEffect, useRef } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import type { ScrollViewInstance, ViewInstance } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fieldFocused, fieldReshaped, fieldTyped } from '../../components/focusedField.ts';
import { type Rests, useRest } from './useRest.ts';

const FIELD = {} as ViewInstance;
const scrollTo = vi.fn();
const at = vi.fn<Rests['at']>();
let rest: ReturnType<typeof useRest>;
let root: Root;

function Page({ rests }: { rests: Rests | undefined }) {
  const scroll = useRef({ scrollTo } as unknown as ScrollViewInstance);
  const offset = useRef(70);
  const now = useRest(scroll, offset, rests);
  useLayoutEffect(() => {
    rest = now;
  });

  return null;
}

const draw = (rests?: Rests) => act(() => root.render(<Page rests={rests} />));
const wait = (ms = 1000) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  scrollTo.mockClear();
  at.mockReset().mockReturnValue(57);
  fieldFocused(FIELD);
  root = createRoot(document.createElement('div'));
  draw({ stops: [], at });
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a page that has stopped', () => {
  it('goes where it may rest, once it has been still', () => {
    rest.moved();
    wait(100);
    rest.moved();
    wait(100);
    expect(scrollTo).not.toHaveBeenCalled();
    wait();

    expect(scrollTo.mock.calls).toEqual([[{ y: 57, animated: true }]]);
  });

  it('stays where it already may, and wherever it likes with no rests', () => {
    at.mockReturnValue(70.5);
    rest.moved();
    wait();
    draw();
    rest.moved();
    wait();

    expect([at.mock.calls.length, scrollTo.mock.calls.length]).toEqual([1, 0]);
  });

  it('waits for the finger on it, and for the drag it became', () => {
    rest.finger('touch', true);
    wait();
    rest.finger('drag', true);
    rest.finger('touch', false);
    rest.moved();
    wait();
    expect(at).not.toHaveBeenCalled();
    rest.finger('drag', false);
    wait();

    expect(at.mock.calls).toEqual([[70, 'hand']]);
  });
});

describe('what moved it', () => {
  const by = () => {
    wait();

    return at.mock.calls.at(-1)?.[1];
  };

  it('is typing where the field in use was taken, typed in or grew, and is told once', () => {
    fieldFocused(FIELD);
    expect(by()).toBe('typing');
    fieldTyped();
    expect(by()).toBe('typing');
    fieldReshaped(FIELD);
    expect(by()).toBe('typing');
    rest.moved();

    expect(by()).toBeNull();
  });

  it('is the hand through the glide and what the drag brings, until something is typed', () => {
    rest.finger('drag', false);
    rest.moved('typing');
    expect(by()).toBe('hand');
    rest.finger('drag', false);
    fieldTyped();

    expect(by()).toBe('typing');
  });
});
