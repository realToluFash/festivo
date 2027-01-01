// @vitest-environment jsdom
import { act, useEffect, useRef } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useJump } from './useJump.ts';

const page = { y: 0, went: [] as [number, boolean][] };
const lands = vi.fn();
let jump: ReturnType<typeof useJump>;
let root: Root;

function Page() {
  const at = useRef(0);
  const held = useJump({
    at,
    smooth: true,
    scrollTo: (y, animated) => {
      page.went.push([y, animated]);
      if (!animated) at.current = y;
    },
  });
  useEffect(() => {
    jump = held;
    scrolled = (y) => {
      at.current = y;
    };
  });

  return null;
}
let scrolled = (_y: number) => undefined as void;
const passes = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  page.went = [];
  lands.mockClear();
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Page />));
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a jump down the page (sc-203809)', () => {
  it('is going until the page is at rest and focus has moved, however long the scroll takes', () => {
    lands.mockImplementation(() => expect(jump.isGoing()).toBe(true));
    jump.go({ to: () => 600, lands });
    expect(page.went).toEqual([[600, true]]);
    for (let y = 40; y <= 600; y += 40) {
      scrolled(y);
      passes(50);
      expect(jump.isGoing()).toBe(true);
    }
    expect(lands).not.toHaveBeenCalled();

    passes(200);
    expect(lands).toHaveBeenCalledOnce();
    expect(jump.isGoing()).toBe(false);
    expect(page.went).toEqual([[600, true]]);
  });

  it('takes no second jump while one is going, and a fresh one after it', () => {
    jump.go({ to: () => 600, lands });
    jump.go({ to: () => 0, lands });
    expect(page.went).toEqual([[600, true]]);
    scrolled(600);
    passes(300);

    jump.go({ to: () => 0, lands });
    expect(page.went.at(-1)).toEqual([0, true]);
  });

  it('puts itself right once at rest, where what folds over the page is taller than was known', () => {
    let folded = 58;
    jump.go({ to: () => 700 - folded, lands });
    scrolled(642);
    folded = 96;
    passes(200);
    expect(page.went.at(-1)).toEqual([604, false]);
    expect(lands).not.toHaveBeenCalled();
    passes(200);
    expect(lands).toHaveBeenCalledOnce();
  });

  it('waits for a scroll that is slow to start, and still puts itself right at its end', () => {
    let folded = 58;
    jump.go({ to: () => 700 - folded, lands });
    passes(300);
    expect(page.went).toEqual([[642, true]]);
    scrolled(300);
    folded = 181;
    passes(50);
    scrolled(642);
    passes(250);
    expect(page.went.slice(1)).toEqual([[519, false]]);
    passes(200);
    expect(lands).toHaveBeenCalledOnce();
  });

  it('puts itself right again where the line over it grows once more', () => {
    let folded = 58;
    jump.go({ to: () => 700 - folded, lands });
    scrolled(642);
    folded = 96;
    passes(200);
    folded = 120;
    passes(200);
    expect(page.went.slice(1)).toEqual([
      [604, false],
      [580, false],
    ]);
    passes(200);
    expect(lands).toHaveBeenCalledOnce();
  });

  it('lands where a page that ends too soon stops', () => {
    jump.go({ to: () => 900, lands });
    scrolled(500);
    passes(150);
    scrolled(500);
    passes(250);
    expect(lands).toHaveBeenCalledOnce();
    expect(jump.isGoing()).toBe(false);
  });

  it('is given up as the page is dragged', () => {
    jump.go({ to: () => 600, lands });
    scrolled(120);
    jump.stop();
    expect(jump.isGoing()).toBe(false);
    passes(2000);
    expect(lands).not.toHaveBeenCalled();
    expect(page.went).toEqual([[600, true]]);
  });

  it('says when it has settled, landed or given up, and at once with none going', async () => {
    const told: string[] = [];
    const tells = (what: string) => jump.settled().then(() => told.push(what));
    await tells('none');
    jump.go({ to: () => 600, lands: () => told.push('lands') });
    void tells('landed');
    scrolled(600);
    await act(async () => vi.advanceTimersByTime(300));
    expect(told).toEqual(['none', 'lands', 'landed']);

    jump.go({ to: () => 0, lands });
    void tells('given up');
    await act(async () => vi.advanceTimersByTime(50));
    expect(told).toHaveLength(3);
    await act(async () => jump.stop());
    expect(told.at(-1)).toBe('given up');
  });

  it('goes nowhere while the place is not drawn', () => {
    jump.go({ to: () => null, lands });
    expect(jump.isGoing()).toBe(false);
    expect(page.went).toEqual([]);
  });
});
