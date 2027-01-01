// @vitest-environment jsdom
import { act, type ReactNode, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Popover } from './SeatingPadPopover.tsx';

interface Scrolls {
  children: ReactNode;
  showsVerticalScrollIndicator: boolean;
  onLayout: (event: { nativeEvent: { layout: { height: number } } }) => void;
  onScroll: (event: { nativeEvent: { contentOffset: { y: number } } }) => void;
  onContentSizeChange: (wide: number, high: number) => void;
}

const device = vi.hoisted(() => ({ OS: 'ios', room: 300, content: 500 }));

vi.mock('react-native', () => ({
  Platform: device,
  StyleSheet: { create: (styles: unknown) => styles },
  Animated: {
    Value: class {
      constructor(public at: number) {}
      setValue(to: number) {
        this.at = to;
      }
    },
  },
  Pressable: 'button',
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ScrollView: ({
    children,
    showsVerticalScrollIndicator: own,
    onLayout,
    onScroll,
    onContentSizeChange,
  }: Scrolls) => {
    useEffect(() => {
      onLayout({ nativeEvent: { layout: { height: device.room } } });
      onContentSizeChange(300, device.content);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
      <button
        data-own={own}
        onClick={() => onScroll({ nativeEvent: { contentOffset: { y: 120 } } })}
      >
        {children}
      </button>
    );
  },
}));
vi.mock('./SeatingSpaceMark.tsx', () => ({ SeatMark: () => null }));
vi.mock('../../components/seating/SeatingMarks.tsx', () => ({ SECTION_INK: {} }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({ LOOK: {} }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({}));
vi.mock('./SeatingPadWords.tsx', () => ({}));
vi.mock('./SeatingRoomParts.tsx', () => ({}));
vi.mock('./seatingRoomWords.ts', () => ({}));
vi.mock('../writeToGuests/WriteLayer.tsx', () => ({
  StayingBar: ({ at, down }: { at: { room: number; content: number }; down: { at: number } }) => (
    <i data-hidden={at.content - at.room} data-down={down.at} />
  ),
}));

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

function opened(on: Partial<typeof device>) {
  Object.assign(device, { OS: 'ios', room: 300, content: 500 }, on);
  const place = () => ({ left: 0, top: 0, most: 300 });
  const draw = (page = 'actions') =>
    act(() =>
      root.render(
        <Popover wide={300} place={place} page={page} onShut={() => undefined} testID="popover">
          Rename
        </Popover>,
      ),
    );
  draw();

  return { draw, bar: () => ({ ...host.querySelector('i')?.dataset }) };
}

describe('a popover on an iPad (sc-190524)', () => {
  it('keeps a scroll bar in sight that knows what is under its foot, and how far it was scrolled', () => {
    const { draw, bar } = opened({});
    expect(bar()).toEqual({ hidden: '200', down: '0' });

    act(() => host.querySelector('button')?.click());
    draw();
    expect(bar().down).toBe('120');
  });

  it('starts another page at its top', () => {
    const { draw, bar } = opened({});
    act(() => host.querySelector('button')?.click());
    draw('shape');

    expect(bar()).toEqual({ hidden: '200', down: '0' });
  });

  it('has nothing under its foot where all of it fits', () => {
    expect(opened({ content: 300 }).bar().hidden).toBe('0');
  });

  it('leaves the bar to Android, which keeps its own in sight', () => {
    expect(opened({ OS: 'android' }).bar()).toEqual({});
    expect(host.querySelector('button')?.dataset.own).toBe('true');
  });
});
