import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = (event: {
  endCoordinates: { screenY: number; height?: number };
  duration?: number;
  easing?: string;
}) => void;

const native = vi.hoisted(() => {
  const listeners = new Map<string, Set<Listener>>();

  return {
    listeners,
    commands: { blur: vi.fn(), focus: vi.fn() },
    focused: vi.fn<() => object | null>(() => null),
    keyboard: {
      isVisible: vi.fn(() => false),
      metrics: vi.fn(() => undefined),
      addListener: vi.fn((name: string, listener: Listener) => {
        const named = listeners.get(name) ?? new Set<Listener>();
        named.add(listener);
        listeners.set(name, named);

        return { remove: () => named.delete(listener) };
      }),
    },
  };
});

const layout = vi.hoisted(() => ({
  configureNext: vi.fn(),
  Types: { keyboard: 'keyboard', easeInEaseOut: 'easeInEaseOut' },
}));

const react = vi.hoisted(() => ({
  values: [] as unknown[],
  effects: [] as (() => (() => void) | undefined)[],
  again: null as number | null,
}));

// No renderer: state writes land in `values` in the order the hook declares them. A render again, with `again` at 0, reads them back and keeps the first render's effects.
vi.mock('react', () => ({
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => (() => void) | undefined) => {
    if (react.again == null) react.effects.push(effect);
  },
  useRef: (current: unknown) => ({ current }),
  useState: (initial: unknown) => {
    const at =
      react.again == null
        ? react.values.push(typeof initial === 'function' ? initial() : initial) - 1
        : react.again++;

    return [react.values[at], (next: unknown) => (react.values[at] = next)];
  },
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  Keyboard: native.keyboard,
  LayoutAnimation: layout,
  TextInput: { State: { currentlyFocusedInput: native.focused } },
  Dimensions: { get: () => ({ height: SCREEN }) },
  codegenNativeCommands: () => native.commands,
}));

const {
  inertUnderAsk,
  letGoInert,
  useKeyboardTopAhead,
  useKeysCover,
  useOnScreenKeysUp,
  useWindowKeysCover,
  watchKeyboardTop,
} = await import('./keyboardWatch.ts');

const SCREEN = 667;

const SHEET_FOOT = 812;
const KEYS_TOP = 648;
const BAR_TOP = 950.5;

function send(name: string, screenY = 0): void {
  native.listeners.get(name)?.forEach((listener) => listener({ endCoordinates: { screenY } }));
}

function cover(top: number | null): number {
  return top == null ? 0 : Math.max(0, SHEET_FOOT - top);
}

describe('watchKeyboardTop on an iPad (sc-67886)', () => {
  beforeEach(() => {
    native.listeners.clear();
    native.keyboard.isVisible.mockReturnValue(false);
  });

  it('follows the hide key down to the bar, so the keys cover nothing', () => {
    const changed = vi.fn<(top: number | null) => void>();
    watchKeyboardTop(() => 0, changed);

    send('keyboardDidShow', KEYS_TOP);
    expect(cover(changed.mock.lastCall![0])).toBe(164);

    send('keyboardDidChangeFrame', BAR_TOP);
    expect(changed.mock.lastCall![0]).toBe(BAR_TOP);
    expect(cover(changed.mock.lastCall![0])).toBe(0);
  });

  it('calls nothing for a frame change while the keys are down', () => {
    const changed = vi.fn<(top: number | null) => void>();
    watchKeyboardTop(() => 0, changed);

    send('keyboardDidChangeFrame', KEYS_TOP);
    expect(changed).not.toHaveBeenCalled();

    send('keyboardDidShow', KEYS_TOP);
    send('keyboardDidHide');
    changed.mockClear();
    send('keyboardDidChangeFrame', BAR_TOP);
    expect(changed).not.toHaveBeenCalled();
  });

  it('stops hearing frame changes once unsubscribed', () => {
    const changed = vi.fn<(top: number | null) => void>();
    const unwatch = watchKeyboardTop(() => 0, changed);

    send('keyboardDidShow', KEYS_TOP);
    unwatch();
    changed.mockClear();
    send('keyboardDidChangeFrame', BAR_TOP);
    expect(changed).not.toHaveBeenCalled();
  });
});

describe('useKeyboardTopAhead on an iPad (sc-103134)', () => {
  beforeEach(() => {
    native.listeners.clear();
    native.keyboard.isVisible.mockReturnValue(false);
    react.values.length = 0;
    react.effects.length = 0;
  });

  function useTopAhead(): () => number | null {
    useKeyboardTopAhead();
    react.effects.forEach((effect) => effect());

    return () => react.values[0] as number | null;
  }

  it('places the keys as they start to rise, and lets them go as they start down', () => {
    const top = useTopAhead();

    send('keyboardDidShow', KEYS_TOP);
    expect(top()).toBeNull();

    send('keyboardWillShow', KEYS_TOP);
    expect(top()).toBe(KEYS_TOP);

    send('keyboardWillHide');
    expect(top()).toBeNull();
  });

  it('follows the hide key down to the bar, so the sheet is covered by nothing', () => {
    const top = useTopAhead();

    send('keyboardWillShow', KEYS_TOP);
    expect(cover(top())).toBe(164);

    send('keyboardWillChangeFrame', BAR_TOP);
    expect(top()).toBe(BAR_TOP);
    expect(cover(top())).toBe(0);
  });

  it('places no keys for the screenY of 0 that Prefer Cross-Fade Transitions reports', () => {
    const top = useTopAhead();

    send('keyboardWillShow', 0);
    expect(top()).toBeNull();
  });

  it('ignores a frame change while the keys are down', () => {
    const top = useTopAhead();

    send('keyboardWillChangeFrame', KEYS_TOP);
    expect(top()).toBeNull();
  });
});

describe('useWindowKeysCover on an iPad upright (sc-149666)', () => {
  const WINDOW = 1376;
  const IPAD_KEYS_TOP = 1010;

  beforeEach(() => {
    native.listeners.clear();
    native.keyboard.isVisible.mockReturnValue(false);
    layout.configureNext.mockClear();
    react.values.length = 0;
    react.effects.length = 0;
  });

  function eased(name: string, screenY = 0): void {
    native.listeners
      .get(name)
      ?.forEach((listener) =>
        listener({ endCoordinates: { screenY }, duration: 250, easing: 'keyboard' }),
      );
  }

  function useMounted(height: number | null = WINDOW, keysUp = true): void {
    useWindowKeysCover(height, keysUp);
    react.effects.forEach((effect) => effect());
  }

  function useCoverAgain(height: number | null = WINDOW, keysUp = true): number {
    react.again = 0;
    try {
      return useWindowKeysCover(height, keysUp);
    } finally {
      react.again = null;
    }
  }

  it('lets the keys go at once as they start down, so nothing left over pads the window', () => {
    useMounted();

    eased('keyboardWillShow', IPAD_KEYS_TOP);
    expect(useCoverAgain()).toBe(366);

    eased('keyboardWillHide');
    expect(useCoverAgain()).toBe(0);
  });

  it('pads nothing for keys reported at the top of the screen', () => {
    useMounted();

    eased('keyboardWillShow', 0);
    expect(useCoverAgain()).toBe(0);
    expect(layout.configureNext).not.toHaveBeenCalled();
  });

  it('eases the padding with the keys as they rise', () => {
    useMounted();

    eased('keyboardWillShow', IPAD_KEYS_TOP);
    expect(layout.configureNext).toHaveBeenCalledWith({
      duration: 250,
      update: { duration: 250, type: 'keyboard' },
    });
  });

  it('hears nothing and animates nothing for a walk not on screen', () => {
    useMounted(null);

    eased('keyboardWillShow', IPAD_KEYS_TOP);
    expect(useCoverAgain(null)).toBe(0);
    expect(layout.configureNext).not.toHaveBeenCalled();
    expect(native.listeners.get('keyboardWillShow')?.size ?? 0).toBe(0);
  });

  it('reads where the keys are now when the walk is shown again, not where they were', () => {
    useMounted();
    eased('keyboardWillShow', IPAD_KEYS_TOP);
    expect(useCoverAgain()).toBe(366);

    expect(useCoverAgain(null)).toBe(0);
    useCoverAgain();
    expect(useCoverAgain()).toBe(0);
  });

  it('pads nothing for keys whose hide was heard before the walk was shown', () => {
    native.keyboard.isVisible.mockReturnValue(true);
    native.keyboard.metrics.mockReturnValue({ screenY: IPAD_KEYS_TOP } as never);
    try {
      useMounted(null, false);
      useCoverAgain(WINDOW, false);
      expect(useCoverAgain(WINDOW, false)).toBe(0);
      expect(useCoverAgain(WINDOW, true)).toBe(366);
    } finally {
      native.keyboard.metrics.mockReturnValue(undefined);
    }
  });

  it('eases the keys back up when the walk was shown before their hide was done', () => {
    native.keyboard.isVisible.mockReturnValue(true);
    native.keyboard.metrics.mockReturnValue({ screenY: IPAD_KEYS_TOP } as never);
    try {
      useMounted(WINDOW, false);
      expect(useCoverAgain(WINDOW, false)).toBe(0);

      eased('keyboardWillShow', IPAD_KEYS_TOP);
      expect(layout.configureNext).toHaveBeenCalledWith({
        duration: 250,
        update: { duration: 250, type: 'keyboard' },
      });
      expect(useCoverAgain(WINDOW, true)).toBe(366);
    } finally {
      native.keyboard.metrics.mockReturnValue(undefined);
    }
  });

  it('stops easing once unsubscribed, as the walk closes', () => {
    useWindowKeysCover(WINDOW, true);
    const stops = react.effects.map((effect) => effect());
    stops.forEach((stop) => stop?.());

    eased('keyboardWillShow', IPAD_KEYS_TOP);
    expect(layout.configureNext).not.toHaveBeenCalled();
  });

  it("pads the tablet walk's measured window by it, only while the walk is shown", () => {
    const walk = readFileSync(join('src', 'components', 'CreateWalkWindow.tsx'), 'utf8');
    expect(walk).toMatch(/useWindowKeysCover\(shown && !phone \? windowHeight : null, keysUp\)/u);
    const tablet = walk.slice(walk.indexOf('testID="createWalk.scrim"'));
    expect(tablet).toMatch(/paddingBottom: keysCover/u);
    expect(tablet).toMatch(
      /onLayout=\{\(event\) => setWindowHeight\(event\.nativeEvent\.layout\.height\)\}/u,
    );
    expect(tablet).not.toMatch(/<KeyboardAvoidingView/u);
  });
});

describe('useKeysCover (sc-32077)', () => {
  beforeEach(() => {
    native.listeners.clear();
    native.keyboard.isVisible.mockReturnValue(false);
    react.values.length = 0;
    react.effects.length = 0;
  });

  const view = {
    current: {
      measureInWindow: (done: (x: number, y: number, w: number, h: number) => void) =>
        done(0, 112, 375, 555),
    },
  };

  it('says what the keys cover of a view below a header and the room above them, until they go', () => {
    useKeysCover(view as never, 0, { offset: 20 });
    const stop = react.effects[0]!();

    send('keyboardDidShow', 451);
    expect(react.values).toEqual([236, 319]);

    send('keyboardDidHide');
    expect(react.values).toEqual([0, null]);

    stop?.();
    send('keyboardDidShow', 451);
    expect(react.values).toEqual([0, null]);
  });

  it("keeps iOS's bar covered through the hide a refusal's blur sends, as the step hears it from useBarOver (sc-121298)", () => {
    const bar = 44;
    const barTop = SCREEN - bar;
    useKeysCover(view as never, 0, { bar });
    react.effects[0]!();

    send('keyboardDidShow', barTop);
    expect(react.values).toEqual([bar, barTop - 112]);

    send('keyboardDidHide');
    expect(react.values).toEqual([bar, barTop - 112]);
  });

  it("gives the step's cover the bar only while no keys are on the screen (sc-121298)", () => {
    expect(readFileSync(join('src', 'steps', 'StepScreen.tsx'), 'utf8')).toMatch(
      /useKeysCover\(page, origin, \{[^}]*bar: keysOnScreen \? 0 : barOver,[^}]*\}\)/u,
    );
  });

  it('listens to nothing while off', () => {
    useKeysCover(view as never, 0, { on: false });
    react.effects[0]!();

    send('keyboardDidShow', 451);
    expect(react.values).toEqual([0, null]);
  });
});

describe('inertUnderAsk (sc-117893)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    native.commands.blur.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function field() {
    return { setNativeProps: vi.fn() };
  }

  it('makes the field take no typing at once, and lets go of its focus only once that has landed', () => {
    const under = field();
    inertUnderAsk(under as never);

    expect(under.setNativeProps).toHaveBeenCalledExactlyOnceWith({ editable: false });
    vi.advanceTimersByTime(99);
    expect(native.commands.blur).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(native.commands.blur).toHaveBeenCalledExactlyOnceWith(under);
  });

  it('gives the field back editable and never blurs it when the ask closes before the focus is let go', () => {
    const under = field();
    const release = inertUnderAsk(under as never);

    vi.advanceTimersByTime(50);
    release();
    vi.advanceTimersByTime(1000);

    expect(native.commands.blur).not.toHaveBeenCalled();
    expect(under.setNativeProps).toHaveBeenLastCalledWith({ editable: true });
  });

  it('gives the field back editable after it has let go of focus', () => {
    const under = field();
    const release = inertUnderAsk(under as never);

    vi.advanceTimersByTime(100);
    release();

    expect(native.commands.blur).toHaveBeenCalledOnce();
    expect(under.setNativeProps.mock.calls).toEqual([[{ editable: false }], [{ editable: true }]]);
  });
});

describe('letGoInert (sc-104924)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    native.commands.blur.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function field() {
    return { setNativeProps: vi.fn(), isConnected: true };
  }

  it('blurs the field once it takes no typing, and makes it editable once the blur has landed and it is gone', () => {
    const under = field();
    const gone = letGoInert(under as never);

    expect(under.setNativeProps).toHaveBeenCalledExactlyOnceWith({ editable: false });
    vi.advanceTimersByTime(99);
    expect(native.commands.blur).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(native.commands.blur).toHaveBeenCalledExactlyOnceWith(under);

    vi.advanceTimersByTime(1000);
    expect(under.setNativeProps).toHaveBeenCalledOnce();
    gone();
    expect(under.setNativeProps).toHaveBeenLastCalledWith({ editable: true });
  });

  it('still blurs a field gone before the blur, and makes it editable only after the blur has landed', () => {
    const under = field();
    letGoInert(under as never)();

    expect(under.setNativeProps).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(100);
    expect(native.commands.blur).toHaveBeenCalledOnce();
    expect(under.setNativeProps).toHaveBeenCalledOnce();

    vi.advanceTimersByTime(100);
    expect(under.setNativeProps.mock.calls).toEqual([[{ editable: false }], [{ editable: true }]]);
  });

  it('leaves a field that has left the screen alone', () => {
    const under = field();
    letGoInert(under as never)();
    under.isConnected = false;
    vi.advanceTimersByTime(1000);

    expect(native.commands.blur).not.toHaveBeenCalled();
    expect(under.setNativeProps).toHaveBeenCalledOnce();
  });
});

describe('useOnScreenKeysUp (sc-121298)', () => {
  const frame = (name: string, height: number) =>
    native.listeners
      .get(name)
      ?.forEach((listener) => listener({ endCoordinates: { screenY: SCREEN - height, height } }));

  beforeEach(() => {
    native.listeners.clear();
    react.values.length = 0;
    react.effects.length = 0;
    useOnScreenKeysUp();
    react.effects.forEach((effect) => effect());
  });

  it('hears the bar iOS 26 floats over a hardware keyboard as no keys', () => {
    frame('keyboardWillShow', 55);

    expect(react.values[0]).toBe(false);
  });

  it('hears on-screen keys as up, and the bar they toggle down to as gone', () => {
    frame('keyboardWillShow', 260);
    expect(react.values[0]).toBe(true);

    frame('keyboardWillChangeFrame', 55);
    expect(react.values[0]).toBe(false);
  });

  it('hears the keys go down', () => {
    frame('keyboardWillShow', 260);
    send('keyboardWillHide');

    expect(react.values[0]).toBe(false);
  });
});

describe('useBarOver (sc-121298)', () => {
  const frame = (name: string, screenY: number, height: number) =>
    native.listeners
      .get(name)
      ?.forEach((listener) => listener({ endCoordinates: { screenY, height } }));
  let fresh: typeof import('./keyboardWatch.ts');

  const mount = () => {
    react.values.length = 0;
    react.effects.length = 0;
    fresh.useBarOver();
    react.effects.forEach((effect) => effect());
  };

  beforeEach(async () => {
    native.listeners.clear();
    native.focused.mockReturnValue(null);
    vi.resetModules();
    fresh = await import('./keyboardWatch.ts');
    mount();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the bar a hide leaves on screen as the keys go down to it', () => {
    frame('keyboardWillShow', SCREEN - 260, 260);
    expect(react.values[0]).toBe(0);

    frame('keyboardWillHide', SCREEN - 48, 48);
    expect(react.values[0]).toBe(48);
  });

  it('lets the bar go with the keys hidden off the screen and no field focused', () => {
    vi.useFakeTimers();
    frame('keyboardWillChangeFrame', SCREEN - 48, 48);
    frame('keyboardWillHide', SCREEN, 48);
    vi.advanceTimersByTime(fresh.BAR_GONE_MS);

    expect(react.values[0]).toBe(0);
  });

  // qa7's #147922: a refusal blurs Mobile number and focuses it again, and iOS reports only the blur's hide.
  it('keeps the bar over a field focused again as the keys are heard going off the screen', () => {
    vi.useFakeTimers();
    frame('keyboardWillHide', SCREEN - 48, 48);
    native.focused.mockReturnValue({});
    frame('keyboardWillHide', SCREEN, 48);
    vi.advanceTimersByTime(fresh.BAR_GONE_MS);

    expect(react.values[0]).toBe(48);
  });

  it('waits for a field focused again only once the hide has run', () => {
    vi.useFakeTimers();
    frame('keyboardWillHide', SCREEN - 48, 48);
    frame('keyboardWillHide', SCREEN, 48);
    vi.advanceTimersByTime(fresh.BAR_GONE_MS - 1);
    native.focused.mockReturnValue({});
    vi.advanceTimersByTime(1);

    expect(react.values[0]).toBe(48);
  });

  it('drops the bar at once for on-screen keys', () => {
    native.focused.mockReturnValue({});
    frame('keyboardWillHide', SCREEN - 48, 48);
    frame('keyboardWillShow', SCREEN - 260, 260);

    expect(react.values[0]).toBe(0);
  });

  // A step that opens with the bar already up heard no event of its own (PR #6021).
  it('starts a step opened under the bar above it', () => {
    frame('keyboardWillHide', SCREEN - 48, 48);
    mount();

    expect(react.values[0]).toBe(48);
  });
});
