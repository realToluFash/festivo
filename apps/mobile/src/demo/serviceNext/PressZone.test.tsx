// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PressZone, usePress } from './PressZone.tsx';
import { SETTLE_MS } from './settle.ts';

type Finger = (event: { nativeEvent: { pageY: number } }) => void;
type Touch = (event: { nativeEvent: { touches: { pageY: number }[] } }) => void;
const fingers = vi.hoisted(() => ({
  down: [] as Finger[],
  touch: [] as Touch[],
  up: [] as (() => void)[],
}));

vi.mock('react-native', () => ({
  View: ({
    children,
    onPointerDown,
    onPointerUp,
    onTouchStart,
  }: {
    children?: ReactNode;
    onPointerDown?: Finger;
    onPointerUp?: () => void;
    onTouchStart?: Touch;
  }) => {
    if (onPointerDown != null) fingers.down.push(onPointerDown);
    if (onPointerUp != null) fingers.up.push(onPointerUp);
    if (onTouchStart != null) fingers.touch.push(onTouchStart);

    return <div>{children}</div>;
  },
}));

let host: HTMLElement;
let root: Root;
const pressed = vi.fn();

function Control() {
  const press = usePress();

  return <button type="button" onClick={() => press(pressed)} />;
}

const show = (
  stands: number,
  {
    strict = false,
    isNew = false,
    ...rest
  }: { strict?: boolean; isNew?: boolean; moved?: (pageY: number) => boolean } = {},
) => {
  fingers.down = [];
  fingers.touch = [];
  fingers.up = [];
  act(() =>
    root.render(
      <PressZone {...{ stands, strict, isNew }} {...rest}>
        <Control />
      </PressZone>,
    ),
  );
};
const down = (pageY = 0) => fingers.down.forEach((tell) => tell({ nativeEvent: { pageY } }));
const lift = () => {
  fingers.up.forEach((tell) => tell());
  act(() => host.querySelector('button')?.click());
};
const tap = (pageY = 0) => {
  down(pageY);
  lift();
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
  pressed.mockClear();
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('a place whose controls have just changed', () => {
  it('acts on the first press', () => {
    show(0);
    tap();

    expect(pressed).toHaveBeenCalledTimes(1);
  });

  it('takes no press for half a second, then takes the next one', () => {
    show(0, { strict: true });
    vi.advanceTimersByTime(5000);
    show(1, { strict: true });
    tap();
    vi.advanceTimersByTime(300);
    tap();
    vi.advanceTimersByTime(SETTLE_MS - 301);
    tap();
    expect(pressed).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    tap();
    expect(pressed).toHaveBeenCalledTimes(1);
  });

  it('cancels a press that began before the change, however long it is held', () => {
    show(0, { strict: true });
    vi.advanceTimersByTime(5000);
    down();
    show(1, { strict: true });
    vi.advanceTimersByTime(3000);
    lift();

    expect(pressed).not.toHaveBeenCalled();
  });

  it('lets a press that began before a change elsewhere on the page through', () => {
    show(0);
    vi.advanceTimersByTime(5000);
    down();
    show(1);
    vi.advanceTimersByTime(300);
    lift();

    expect(pressed).toHaveBeenCalledTimes(1);
  });

  it('takes no press from before it was there', () => {
    show(0, { strict: true, isNew: true });
    tap();

    expect(pressed).not.toHaveBeenCalled();
  });

  it('waits only where the change was', () => {
    const moved = (pageY: number) => pageY >= 680;
    show(0, { moved });
    vi.advanceTimersByTime(5000);
    show(1, { moved });
    tap(700);
    expect(pressed).not.toHaveBeenCalled();

    tap(300);
    expect(pressed).toHaveBeenCalledTimes(1);
  });

  it('reads where a browser’s touch is from its fingers', () => {
    const moved = (pageY: number) => pageY >= 680;
    show(0, { moved });
    vi.advanceTimersByTime(5000);
    show(1, { moved });
    fingers.touch.forEach((tell) => tell({ nativeEvent: { touches: [{ pageY: 731 }] } }));
    lift();

    expect(pressed).not.toHaveBeenCalled();
  });

  it('asks the page around it too', () => {
    const page = (stands: number) => {
      fingers.down = [];
      fingers.up = [];
      act(() =>
        root.render(
          <PressZone stands={stands}>
            <PressZone stands={0} strict>
              <Control />
            </PressZone>
          </PressZone>,
        ),
      );
    };
    page(0);
    vi.advanceTimersByTime(5000);
    page(1);
    tap();

    expect(pressed).not.toHaveBeenCalled();
  });

  it('takes a key or a screen reader’s press at once', () => {
    show(0, { strict: true });
    vi.advanceTimersByTime(5000);
    show(1, { strict: true });
    act(() => host.querySelector('button')?.click());

    expect(pressed).toHaveBeenCalledTimes(1);
  });
});
