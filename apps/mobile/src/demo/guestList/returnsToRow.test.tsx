// @vitest-environment jsdom
import { act, useImperativeHandle } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import type { FlatListInstance, ViewInstance } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import type { Placing } from './GuestListPhone.tsx';
import { holdingOf, scrollsOf } from './holds.ts';
import { type Returned, useReturnsToRow } from './returnsToRow.ts';

vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));

const FRAME = { top: 60, tall: 700 };
const PINNED = 56;
const FOOT = 100;
const ROW = 80;
const FIELD = { current: null };

type Measured = (found: (x: number, y: number, wide: number, tall: number) => void) => void;

/** A list as long as it says, with one row so far down it, already drawn. */
function listWith({ at, long }: { at: number; long: number }) {
  const page = { offset: 0 };
  const box = (measureInWindow: Measured) => ({
    current: { measureInWindow } as unknown as ViewInstance,
  });
  const list = {
    current: {
      scrollToOffset: ({ offset }: { offset: number }) => {
        page.offset = Math.min(offset, long - FRAME.tall);
      },
    } as unknown as FlatListInstance,
  };
  const placing: Placing = {
    frame: box((found) => found(0, FRAME.top, 0, FRAME.tall)),
    target: { current: null },
    offset: {
      get current() {
        return page.offset;
      },
    },
    room: { current: PINNED },
    tall: { current: long },
    scrolls: scrollsOf(),
    returning: holdingOf(),
    foot: FOOT,
  };

  return {
    list,
    placing,
    row: box((found) => found(0, FRAME.top + at - page.offset, 0, ROW)).current,
    /** How far under what stays over the list the row then stands. */
    under: () => at - page.offset - PINNED,
  };
}

let root: Root;

function Listed({ of, returned }: { of: ReturnType<typeof listWith>; returned: Returned | null }) {
  const { row } = useReturnsToRow(
    of.list,
    of.placing,
    { returned, resets: 0, inHand: null },
    () => undefined,
    () => 7,
    FIELD,
  );
  useImperativeHandle(row, () => of.row);

  return null;
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  vi.mocked(moveScreenReaderFocus).mockClear();
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function goTo(where: { at: number; long: number }, returned: Returned) {
  const made = listWith(where);
  act(() => root.render(<Listed of={made} returned={null} />));
  act(() => root.render(<Listed of={made} returned={returned} />));
  act(() => vi.advanceTimersByTime(4000));

  return made;
}

describe('a guest’s row brought to the reader', () => {
  it('only comes into view once their page is left', () => {
    const { under } = goTo({ at: 2000, long: 9000 }, { guest: 'a' });

    expect(under()).toBe(FRAME.tall - PINNED - FOOT - ROW);
    expect(moveScreenReaderFocus).toHaveBeenCalledTimes(1);
  });

  it('leads the list where it was asked for, with room for who is under it', () => {
    for (const at of [300, 2000]) {
      const { row, under } = goTo({ at, long: 9000 }, { guest: 'a', leads: true });

      expect(under()).toBe(0);
      expect(moveScreenReaderFocus).toHaveBeenLastCalledWith(row);
    }
  });

  it('goes as far as the list does, and still has the focus', () => {
    const { row, under } = goTo({ at: 8700, long: 9000 }, { guest: 'a', leads: true });

    expect(under()).toBe(8700 - (9000 - FRAME.tall) - PINNED);
    expect(moveScreenReaderFocus).toHaveBeenCalledWith(row);
  });

  it('stays where it is in a list with nowhere to go', () => {
    const { row, under } = goTo({ at: 300, long: FRAME.tall }, { guest: 'a', leads: true });

    expect(under()).toBe(300 - PINNED);
    expect(moveScreenReaderFocus).toHaveBeenCalledWith(row);
  });
});
