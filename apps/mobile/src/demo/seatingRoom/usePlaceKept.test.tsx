// @vitest-environment jsdom
import { act, useImperativeHandle } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { ListViewToken } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Item } from './seatingRoomItems.ts';
import { usePlaceKept } from './usePlaceKept.ts';

const rows: readonly Item[] = [0, 1, 2].map((n) => ({
  kind: 'result',
  key: `row.${n}`,
  side: 'seated',
  count: n,
  last: false,
}));
const list = { scrollToIndex: vi.fn(), scrollToOffset: vi.fn() };

function Guests({ upright, field }: { upright: boolean; field: (() => number) | null }) {
  const { list: held, onViewableItemsChanged } = usePlaceKept(rows, null, upright, false, field);
  useImperativeHandle(held, () => list as never);

  return (
    <button
      onClick={() =>
        onViewableItemsChanged({ viewableItems: [{ item: rows[1] } as ListViewToken] })
      }
    />
  );
}

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  vi.clearAllMocks();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function turned(field: (() => number) | null) {
  act(() => root.render(<Guests upright field={field} />));
  act(() => host.querySelector('button')?.click());
  act(() => root.render(<Guests upright={false} field={field} />));
  act(() => vi.runAllTimers());
}

describe('the guests’ list through a turn (sc-190524)', () => {
  it('goes back to whoever was at the top', () => {
    turned(null);

    expect(list.scrollToIndex).toHaveBeenLastCalledWith(expect.objectContaining({ index: 1 }));
    expect(list.scrollToOffset).not.toHaveBeenCalled();
  });

  it('goes back to the search while somebody types in it, where the turn has laid it out', () => {
    const heights = [140, 236, 236];
    turned(() => heights.shift() ?? 236);

    expect(list.scrollToOffset).toHaveBeenLastCalledWith({ offset: 236, animated: false });
    expect(list.scrollToIndex).not.toHaveBeenCalled();
  });
});
