import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SightScroll } from './intoView.ts';
import type { ScreenReaderTarget } from './screenReaderFocus.ts';
import { focusBeforeNoticeCloses } from './todayNoticeFocus.ts';

const device = vi.hoisted(() => ({
  reader: vi.fn<() => boolean | null>(),
  focusModule: {} as { focus?: (tag: number) => Promise<boolean> },
  hover: vi.fn(),
  frames: [] as (() => void)[],
  bring: vi.fn(),
}));

vi.mock('react-native', () => ({
  AccessibilityInfo: { isScreenReaderEnabled: () => Promise.resolve(true) },
  findNodeHandle: () => 7,
}));
vi.mock('../../modules/keyboard-focus/index.ts', () => ({ keyOrderModule: null }));
vi.mock('../../modules/screen-reader-focus/index.ts', () => ({
  screenReaderFocusModule: device.focusModule,
}));
vi.mock('./screenReaderNow.ts', () => ({ screenReaderNow: device.reader }));
vi.mock('./screenReaderFocus.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./screenReaderFocus.ts')>()),
  moveScreenReaderFocus: device.hover,
}));
vi.mock('./afterMount.ts', () => ({
  afterMount: (then: () => void) => {
    device.frames.push(then);
    return () => {
      const at = device.frames.indexOf(then);
      if (at >= 0) device.frames.splice(at, 1);
    };
  },
}));
vi.mock('./intoView.ts', () => ({ bringIntoView: device.bring }));

const scroll = {} as SightScroll;
const target = { isConnected: true } as ScreenReaderTarget;

describe('Today’s sign-in notices hand TalkBack its next item before closing', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    device.frames.length = 0;
    device.reader.mockReturnValue(true);
    delete device.focusModule.focus;
    device.bring.mockImplementation((_scroll, _target, _animated, _sight, measured) => {
      measured?.({ to: 350 });
    });
  });

  it('jumps to the target, waits for native focus, then closes without sending focus twice', async () => {
    let tookFocus: (focused: boolean) => void = () => {};
    const focus = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          tookFocus = resolve;
        }),
    );
    device.focusModule.focus = focus;
    const close = vi.fn();

    focusBeforeNoticeCloses(scroll, target, close);
    await vi.waitFor(() => expect(focus).toHaveBeenCalledExactlyOnceWith(7));

    expect(device.bring).toHaveBeenCalledExactlyOnceWith(
      scroll,
      target,
      false,
      {},
      expect.any(Function),
    );
    expect(device.bring).toHaveBeenCalledBefore(focus);
    expect(close).not.toHaveBeenCalled();

    tookFocus(true);
    await vi.waitFor(() => expect(close).toHaveBeenCalledExactlyOnceWith(true));
    device.frames.shift()?.();

    expect(device.bring).toHaveBeenLastCalledWith(scroll, target, false);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(device.hover).not.toHaveBeenCalled();
  });

  it('asks for the usual fallback when native focus is refused', async () => {
    device.focusModule.focus = vi.fn().mockResolvedValue(false);
    const close = vi.fn();

    focusBeforeNoticeCloses(scroll, target, close);

    await vi.waitFor(() => expect(close).toHaveBeenCalledExactlyOnceWith(false));
    expect(device.frames).toHaveLength(0);
  });

  it('asks for the usual fallback when the native call rejects', async () => {
    device.focusModule.focus = vi.fn().mockRejectedValue(new Error('view is gone'));
    const close = vi.fn();

    focusBeforeNoticeCloses(scroll, target, close);

    await vi.waitFor(() => expect(close).toHaveBeenCalledExactlyOnceWith(false));
    expect(device.hover).not.toHaveBeenCalled();
  });

  it('sends a hover before closing on an older native build', async () => {
    const close = vi.fn();
    focusBeforeNoticeCloses(scroll, target, close);

    await vi.waitFor(() => expect(device.hover).toHaveBeenCalledExactlyOnceWith(target));
    expect(close).not.toHaveBeenCalled();
    device.frames.shift()?.();

    expect(close).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('neither scrolls nor focuses with the reader off', async () => {
    device.reader.mockReturnValue(false);
    const close = vi.fn();
    focusBeforeNoticeCloses(scroll, target, close);

    await vi.waitFor(() => expect(close).toHaveBeenCalledExactlyOnceWith(false));
    expect(device.bring).not.toHaveBeenCalled();
    expect(device.hover).not.toHaveBeenCalled();
  });

  it('cancels a handoff still waiting for the scroll measurement', async () => {
    let measured: () => void = () => {};
    device.bring.mockImplementation((_scroll, _target, _animated, _sight, callback) => {
      measured = callback;
    });
    const close = vi.fn();

    const cancel = focusBeforeNoticeCloses(scroll, target, close);
    await vi.waitFor(() => expect(device.bring).toHaveBeenCalledTimes(1));
    cancel();
    measured();

    expect(close).not.toHaveBeenCalled();
    expect(device.hover).not.toHaveBeenCalled();
  });
});
