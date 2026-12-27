import { beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({
  platform: { OS: 'android' },
  sendAccessibilityEvent: vi.fn(),
  setAccessibilityFocus: vi.fn(),
  focus: vi.fn<(tag: number) => Promise<boolean>>(),
  keepFocusFrom: vi.fn(async () => undefined),
  keepFieldFocusFrom: vi.fn(async () => undefined),
  holds: vi.fn(),
  findNodeHandle: vi.fn<() => number | null>().mockReturnValue(7),
  watchFocusHandoff: vi.fn(async () => undefined),
  arriveFocusHandoff: vi.fn(async () => undefined),
  watchListFocus: vi.fn(async () => undefined),
  unwatchListFocus: vi.fn(async () => undefined),
  keyFocus: vi.fn(async () => true),
}));

vi.mock('../../modules/keyboard-focus/index.ts', () => ({
  keyOrderModule: { focus: native.keyFocus, setRound: vi.fn() },
}));

vi.mock('../../modules/screen-reader-focus/index.ts', () => ({
  screenReaderFocusModule: {
    focus: native.focus,
    keepFocusFrom: native.keepFocusFrom,
    keepFieldFocusFrom: native.keepFieldFocusFrom,
    holds: native.holds,
    watchFocusHandoff: native.watchFocusHandoff,
    watchListFocus: native.watchListFocus,
    unwatchListFocus: native.unwatchListFocus,
  },
}));

vi.mock('react-native', () => ({
  Platform: native.platform,
  AccessibilityInfo: {
    sendAccessibilityEvent: native.sendAccessibilityEvent,
    setAccessibilityFocus: native.setAccessibilityFocus,
    isScreenReaderEnabled: () => Promise.resolve(false),
    addEventListener: () => ({ remove: () => {} }),
  },
  findNodeHandle: native.findNodeHandle,
}));

const { screenReaderFocusModule } = await import('../../modules/screen-reader-focus/index.ts');
const {
  arriveFocusHandoff,
  focusField,
  focusScreenReaderWithFallback,
  keepFieldFocusFrom,
  moveFocusBack,
  moveKeys,
  moveKeysBack,
  moveTabletKeys,
  moveScreenReaderFocus,
  screenReaderHolds,
  watchFocusHandoff,
  watchListFocus,
} = await import('./screenReaderFocus.ts');

type Target = Parameters<typeof moveScreenReaderFocus>[0];
const view = (isConnected: boolean, focus = vi.fn(), setNativeProps = vi.fn()) =>
  ({ isConnected, focus, setNativeProps }) as unknown as Target;

describe('a field as the keyboard opens (sc-204291)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('asks the native module to keep TalkBack on it', () => {
    keepFieldFocusFrom(view(true) as Parameters<typeof keepFieldFocusFrom>[0], 'back');
    expect(native.keepFieldFocusFrom).toHaveBeenCalledExactlyOnceWith(7, 'back');
  });

  it('asks nothing for a field that has left the page', () => {
    keepFieldFocusFrom(view(false) as Parameters<typeof keepFieldFocusFrom>[0], 'back');
    keepFieldFocusFrom(null, 'back');
    expect(native.keepFieldFocusFrom).not.toHaveBeenCalled();
  });

  it('does nothing on a build without the native watch', () => {
    const module = screenReaderFocusModule!;
    delete module.keepFieldFocusFrom;
    try {
      expect(() =>
        keepFieldFocusFrom(view(true) as Parameters<typeof keepFieldFocusFrom>[0], 'back'),
      ).not.toThrow();
    } finally {
      module.keepFieldFocusFrom = native.keepFieldFocusFrom;
    }
  });
});

describe('native-first screen reader focus (sc-203113)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    native.platform.OS = 'android';
  });

  it('moves focus through native code once when it succeeds', async () => {
    const target = view(true);
    native.focus.mockResolvedValueOnce(true);

    await focusScreenReaderWithFallback(target, () => target);

    expect(native.focus).toHaveBeenCalledExactlyOnceWith(7);
    expect(native.sendAccessibilityEvent).not.toHaveBeenCalled();
  });

  it('guards the move against the stray control once native focus succeeds', async () => {
    const target = view(true);
    native.focus.mockResolvedValueOnce(true);

    await focusScreenReaderWithFallback(target, () => target, 'back');

    expect(native.focus).toHaveBeenCalledExactlyOnceWith(7);
    expect(native.keepFocusFrom).toHaveBeenCalledExactlyOnceWith(7, 'back');
    expect(native.sendAccessibilityEvent).not.toHaveBeenCalled();
  });

  it('sets no guard when the request is cancelled while native focus is pending', async () => {
    const target = view(true);
    const result = Promise.withResolvers<boolean>();
    native.focus.mockReturnValueOnce(result.promise);
    let current: Target = target;

    const request = focusScreenReaderWithFallback(target, () => current, 'back');
    current = null;
    result.resolve(true);
    await request;

    expect(native.keepFocusFrom).not.toHaveBeenCalled();
  });

  it('moves focus without a guard on a build that has none', async () => {
    const target = view(true);
    const module = screenReaderFocusModule!;
    native.focus.mockResolvedValueOnce(true);
    delete module.keepFocusFrom;
    try {
      await focusScreenReaderWithFallback(target, () => target, 'back');
      expect(native.sendAccessibilityEvent).not.toHaveBeenCalled();
    } finally {
      module.keepFocusFrom = native.keepFocusFrom;
    }
  });

  it('falls back once when native focus fails and the target is still current', async () => {
    const target = view(true);
    const result = Promise.withResolvers<boolean>();
    native.focus.mockReturnValueOnce(result.promise);

    const request = focusScreenReaderWithFallback(target, () => target);
    expect(native.sendAccessibilityEvent).not.toHaveBeenCalled();
    result.resolve(false);
    await request;

    expect(native.focus).toHaveBeenCalledExactlyOnceWith(7);
    expect(native.sendAccessibilityEvent).toHaveBeenCalledExactlyOnceWith(target, 'viewHoverEnter');
  });

  it('falls back once when the native request rejects', async () => {
    const target = view(true);
    native.focus.mockRejectedValueOnce(new Error('Native focus failed'));

    await focusScreenReaderWithFallback(target, () => target);

    expect(native.sendAccessibilityEvent).toHaveBeenCalledExactlyOnceWith(target, 'viewHoverEnter');
  });

  it('falls back on a build without native focus', async () => {
    const target = view(true);
    const module = screenReaderFocusModule!;
    delete module.focus;
    try {
      await focusScreenReaderWithFallback(target, () => target);
      expect(native.focus).not.toHaveBeenCalled();
      expect(native.sendAccessibilityEvent).toHaveBeenCalledExactlyOnceWith(
        target,
        'viewHoverEnter',
      );
    } finally {
      module.focus = native.focus;
    }
  });

  it('skips a detached target even if the caller still holds its ref', async () => {
    const target = { isConnected: true };
    const handle = target as Target;
    const result = Promise.withResolvers<boolean>();
    native.focus.mockReturnValueOnce(result.promise);

    const request = focusScreenReaderWithFallback(handle, () => handle);
    target.isConnected = false;
    result.resolve(false);
    await request;

    expect(native.focus).toHaveBeenCalledExactlyOnceWith(7);
    expect(native.sendAccessibilityEvent).not.toHaveBeenCalled();
  });

  it.each([
    ['replaced', view(true)],
    ['cancelled', null],
  ])('skips the fallback when the request is %s while native focus is pending', async (_, next) => {
    const target = view(true);
    const result = Promise.withResolvers<boolean>();
    native.focus.mockReturnValueOnce(result.promise);
    let current = target;

    const request = focusScreenReaderWithFallback(target, () => current);
    current = next;
    result.resolve(false);
    await request;

    expect(native.focus).toHaveBeenCalledExactlyOnceWith(7);
    expect(native.sendAccessibilityEvent).not.toHaveBeenCalled();
  });
});

describe('watching focus through a New countdown', () => {
  const stops = ['new.cancel', 'new.bubble'] as const;

  beforeEach(() => vi.clearAllMocks());

  it('lets the caller fall back on a build without the watcher', () => {
    const module = screenReaderFocusModule!;
    delete module.watchFocusHandoff;
    try {
      expect(watchFocusHandoff(view(true), 'new', stops)).toBe(false);
    } finally {
      module.watchFocusHandoff = native.watchFocusHandoff;
    }
  });

  it.each([null, view(false)])(
    'lets the caller fall back for an unavailable ref (%s)',
    (target) => {
      expect(watchFocusHandoff(target, 'new', stops)).toBe(false);
      expect(native.watchFocusHandoff).not.toHaveBeenCalled();
    },
  );

  it('lets the caller fall back when the ref has no native tag', () => {
    native.findNodeHandle.mockReturnValueOnce(null);
    expect(watchFocusHandoff(view(true), 'new', stops)).toBe(false);
    expect(native.watchFocusHandoff).not.toHaveBeenCalled();
  });

  it('reports when it dispatches the handoff to the native watcher', () => {
    expect(watchFocusHandoff(view(true), 'new', stops)).toBe(true);
    expect(native.watchFocusHandoff).toHaveBeenCalledExactlyOnceWith(7, 'new', stops);
  });

  it('uses the original watcher arguments on a build without arrival support', () => {
    expect(watchFocusHandoff(view(true), 'new', stops, true)).toBe(true);
    expect(native.watchFocusHandoff).toHaveBeenCalledExactlyOnceWith(7, 'new', stops);
  });

  it('defers the handoff and signals arrival with the same key on a supported build', () => {
    const module = screenReaderFocusModule!;
    module.arriveFocusHandoff = native.arriveFocusHandoff;
    try {
      expect(watchFocusHandoff(view(true), 'new', stops, true)).toBe(true);
      expect(native.watchFocusHandoff).toHaveBeenCalledExactlyOnceWith(7, 'new', stops, true);
      arriveFocusHandoff('new');
      expect(native.arriveFocusHandoff).toHaveBeenCalledExactlyOnceWith('new');
    } finally {
      delete module.arriveFocusHandoff;
    }
  });
});

describe('watching focus as a row changes lists', () => {
  const sections = ['sending', 'scheduled', 'done'];

  beforeEach(() => vi.clearAllMocks());

  it('watches the Android list until its ref is detached', () => {
    native.platform.OS = 'android';

    const stop = watchListFocus(
      view(true) as Parameters<typeof watchListFocus>[0],
      sections,
      'message.',
      'title',
    );
    expect(native.watchListFocus).toHaveBeenCalledExactlyOnceWith(7, sections, 'message.', 'title');

    stop?.();
    expect(native.unwatchListFocus).toHaveBeenCalledExactlyOnceWith(7);
  });

  it('leaves iOS alone', () => {
    native.platform.OS = 'ios';

    expect(
      watchListFocus(
        view(true) as Parameters<typeof watchListFocus>[0],
        sections,
        'message.',
        'title',
      ),
    ).toBeUndefined();
    expect(native.watchListFocus).not.toHaveBeenCalled();
  });
});

describe('a focus move on a view that has gone does nothing (sc-87242)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('on android, a mounted view takes a hover, not a focus', () => {
    native.platform.OS = 'android';
    const target = view(true);
    moveScreenReaderFocus(target);
    expect(native.sendAccessibilityEvent).toHaveBeenCalledExactlyOnceWith(target, 'viewHoverEnter');
    expect(native.setAccessibilityFocus).not.toHaveBeenCalled();
  });

  it('on ios, a mounted view takes a focus, not a hover', () => {
    native.platform.OS = 'ios';
    moveScreenReaderFocus(view(true));
    expect(native.setAccessibilityFocus).toHaveBeenCalledExactlyOnceWith(7);
    expect(native.sendAccessibilityEvent).not.toHaveBeenCalled();
  });

  it.each(['android', 'ios'])('on %s, an unmounted view is left alone', (os) => {
    native.platform.OS = os;
    moveScreenReaderFocus(view(false));
    expect(native.sendAccessibilityEvent).not.toHaveBeenCalled();
    expect(native.setAccessibilityFocus).not.toHaveBeenCalled();
  });
});

describe('focus handed back once a panel or card closes (sc-146603)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('on android, the view takes the keyboard’s focus as well as TalkBack’s', () => {
    native.platform.OS = 'android';
    const focus = vi.fn();
    const target = view(true, focus);
    moveFocusBack(target);
    expect(native.sendAccessibilityEvent).toHaveBeenCalledExactlyOnceWith(target, 'viewHoverEnter');
    expect(focus).toHaveBeenCalledOnce();
  });

  it('on android, a view is given preferred focus, since its focus() moves no keys there, and the flag is lifted after (sc-146603)', () => {
    vi.useFakeTimers();
    native.platform.OS = 'android';
    const setNativeProps = vi.fn();
    moveKeysBack(view(true, vi.fn(), setNativeProps));
    expect(setNativeProps).toHaveBeenCalledExactlyOnceWith({ hasTVPreferredFocus: true });
    vi.runAllTimers();
    expect(setNativeProps).toHaveBeenLastCalledWith({ hasTVPreferredFocus: false });
    vi.useRealTimers();
  });

  it('on android, moving only the keys leaves TalkBack where it is (sc-157591)', () => {
    vi.useFakeTimers();
    native.platform.OS = 'android';
    const setNativeProps = vi.fn();
    moveKeys(view(true, vi.fn(), setNativeProps));
    expect(native.sendAccessibilityEvent).not.toHaveBeenCalled();
    expect(setNativeProps).toHaveBeenCalledWith({ hasTVPreferredFocus: true });
    vi.runAllTimers();
    vi.useRealTimers();
  });

  it('on android, a sheet’s opener is not given preferred focus, which would leave it focusable in touch mode', () => {
    native.platform.OS = 'android';
    const setNativeProps = vi.fn();
    moveFocusBack(view(true, vi.fn(), setNativeProps));
    expect(setNativeProps).not.toHaveBeenCalled();
  });

  it('on ios, the tablet’s room asks the iPad’s key order to focus the view, which it does only while a keyboard is in use (sc-164484)', () => {
    native.platform.OS = 'ios';
    const focus = vi.fn();
    moveTabletKeys(view(true, focus));
    expect(native.keyFocus).toHaveBeenCalledExactlyOnceWith(7);
    expect(focus).not.toHaveBeenCalled();
    expect(native.setAccessibilityFocus).not.toHaveBeenCalled();
  });

  it('on ios, a view that has gone is not given the keys', () => {
    native.platform.OS = 'ios';
    moveTabletKeys(view(false));
    expect(native.keyFocus).not.toHaveBeenCalled();
  });

  it('on ios, a panel’s keys moved outside the room stay where iOS puts them, so an iPhone with a keyboard is as it was', () => {
    native.platform.OS = 'ios';
    moveKeys(view(true));
    expect(native.keyFocus).not.toHaveBeenCalled();
  });

  it('on ios, handing the keys back in the tablet’s room moves them as well as VoiceOver', () => {
    native.platform.OS = 'ios';
    moveKeysBack(view(true));
    expect(native.keyFocus).toHaveBeenCalledExactlyOnceWith(7);
    expect(native.setAccessibilityFocus).toHaveBeenCalledExactlyOnceWith(7);
  });

  it('on ios, only VoiceOver’s focus moves', () => {
    native.platform.OS = 'ios';
    const focus = vi.fn();
    moveFocusBack(view(true, focus));
    expect(native.setAccessibilityFocus).toHaveBeenCalledExactlyOnceWith(7);
    expect(focus).not.toHaveBeenCalled();
  });

  it('on android, a view that has gone takes no focus', () => {
    native.platform.OS = 'android';
    const focus = vi.fn();
    moveFocusBack(view(false, focus));
    expect(focus).not.toHaveBeenCalled();
  });
});

describe('a field whose words came back takes the keys and the screen reader (sc-147622)', () => {
  beforeEach(() => vi.clearAllMocks());

  type Field = Parameters<typeof focusField>[0];
  const field = (isConnected: boolean, focus = vi.fn()) =>
    ({ isConnected, focus }) as unknown as Field;

  it('on ios, the field takes the keyboard’s focus as well as VoiceOver’s', () => {
    native.platform.OS = 'ios';
    const focus = vi.fn();
    focusField(field(true, focus));
    expect(focus).toHaveBeenCalledOnce();
    expect(native.setAccessibilityFocus).toHaveBeenCalledExactlyOnceWith(7);
  });

  it('on android, the field takes the keyboard’s focus as well as TalkBack’s', () => {
    native.platform.OS = 'android';
    const focus = vi.fn();
    const target = field(true, focus);
    focusField(target);
    expect(focus).toHaveBeenCalledOnce();
    expect(native.sendAccessibilityEvent).toHaveBeenCalledExactlyOnceWith(target, 'viewHoverEnter');
  });

  it.each(['android', 'ios'])('on %s, a field that has gone takes no focus', (os) => {
    native.platform.OS = os;
    const focus = vi.fn();
    focusField(field(false, focus));
    focusField(null);
    expect(focus).not.toHaveBeenCalled();
  });
});

describe('whether the screen reader is on a view (sc-147622)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('asks the native check by the view’s tag', async () => {
    native.holds.mockResolvedValueOnce(true);

    expect(await screenReaderHolds(view(true))).toBe(true);
    expect(native.holds).toHaveBeenCalledExactlyOnceWith(7);
  });

  it('says no for a view that has gone, without asking', async () => {
    expect(await screenReaderHolds(view(false))).toBe(false);
    expect(await screenReaderHolds(null)).toBe(false);
    expect(native.holds).not.toHaveBeenCalled();
  });

  it('says no when the check fails', async () => {
    native.holds.mockRejectedValueOnce(new Error('gone'));

    expect(await screenReaderHolds(view(true))).toBe(false);
  });
});
