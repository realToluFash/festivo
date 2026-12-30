// @vitest-environment jsdom
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { scrollsOf } from './holds.ts';
import { restsOver, searchOver, useKeysOver, useRestsThere } from './rowsOverKeys.ts';

const keys = vi.hoisted(() => ({ top: null as number | null }));

vi.mock('../../components/keyboardWatch.ts', () => ({ useKeyboardTopAhead: () => keys.top }));
vi.mock('../phoneFoot.tsx', () => ({ bandOf: () => ({ top: 24, bottom: 820 }) }));

const TALL = 796;
const KEYS = 398;
const COUNT = 214;
const NAMES = 262;
const starts = [COUNT, NAMES] as const;

describe('where a searched list rests over an iPad’s keyboard (sc-190518)', () => {
  it.each([
    ['its top, with the keys down', 0, 700, 0],
    ['its top, where every match shows there', KEYS, 390, 0],
    ['the search, with its count, where that leaves them room', KEYS, 600, COUNT],
    ['the names, where the count would hide the last of them', KEYS, 640, NAMES],
    ['the names, with more matches than there is room for', KEYS, 9000, NAMES],
  ])('is %s', (_, covered, ends, offset) => {
    const rest = restsOver({ tall: TALL, keys: covered }, { starts, ends });
    expect(rest.offset).toBe(offset);
    if (offset > 0) expect(Math.max(ends, ends + rest.foot) - TALL).toBeGreaterThanOrEqual(offset);
  });
});

describe('where the list rests with nothing typed yet (sc-190518)', () => {
  it.each([
    ['its top, with the keys down', 0, 480, 0],
    ['its top, where the whole search shows there', KEYS, 390, 0],
    ['as far down as shows the whole search', KEYS, 480, 90],
  ])('is %s', (_, covered, foot, offset) => {
    const rest = searchOver({ tall: TALL, keys: covered }, { foot, ends: 820 });
    expect(rest.offset).toBe(offset);
    expect(820 + rest.foot - TALL).toBeGreaterThanOrEqual(offset);
  });
});

describe('keeping it there', () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const sent = vi.fn();
  const list = { current: { scrollToOffset: sent } } as never;
  const frame = { current: null };
  const scrolls = scrollsOf();
  let root: Root;
  let drags = () => {};
  let covers = 0;
  function List({ typed, offset, resets }: { typed: string; offset: number; resets: number }) {
    const { over, onPage } = useKeysOver(frame, typed !== '');
    drags = useRestsThere(list, scrolls, offset, resets);
    covers = over.keys;

    return <button onClick={onPage} />;
  }
  const host = document.createElement('div');
  const draw = (typed: string, offset: number, resets: number) =>
    act(() => root.render(<List {...{ typed, offset, resets }} />));
  const wentTo = () => sent.mock.calls.map(([to]) => (to as { offset: number }).offset);

  beforeEach(() => {
    sent.mockClear();
    keys.top = null;
    root = createRoot(host);
  });
  afterEach(() => act(() => root.unmount()));

  it('counts the keys only while a search is typed', () => {
    keys.top = 422;
    draw('', 0, 0);
    act(() => host.querySelector('button')!.click());
    expect(covers).toBe(0);
    draw('Nwosu', 0, 1);
    expect(covers).toBe(KEYS);
  });

  it('goes there, again for each list drawn anew, and back to the top after', () => {
    draw('', 0, 0);
    draw('N', 0, 1);
    expect(wentTo()).toEqual([]);
    draw('N', NAMES, 1);
    draw('Nw', NAMES, 2);
    draw('Nw', 0, 2);
    expect(wentTo()).toEqual([NAMES, NAMES, 0]);
  });

  it('leaves a list its reader has moved, until they type again', () => {
    draw('N', NAMES, 1);
    act(() => drags());
    draw('N', 0, 1);
    expect(wentTo()).toEqual([NAMES]);
    draw('Nw', COUNT, 2);
    expect(wentTo()).toEqual([NAMES, COUNT]);
  });
});
