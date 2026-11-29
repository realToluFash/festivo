import { beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = (event: { endCoordinates: { screenY: number } }) => void;

const native = vi.hoisted(() => {
  const listeners = new Map<string, Set<Listener>>();

  return {
    listeners,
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

const react = vi.hoisted(() => ({
  values: [] as unknown[],
  effects: [] as (() => (() => void) | undefined)[],
}));

// One render, no renderer: state writes land in `values` in the order the hook declares them.
vi.mock('react', () => ({
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => (() => void) | undefined) => react.effects.push(effect),
  useRef: (current: unknown) => ({ current }),
  useState: (initial: unknown) => {
    const at = react.values.push(initial) - 1;

    return [initial, (next: unknown) => (react.values[at] = next)];
  },
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  Keyboard: native.keyboard,
  codegenNativeCommands: () => ({}),
}));

const { useKeysCover, watchKeyboardTop } = await import('./keyboardWatch.ts');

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
    expect(changed).toHaveBeenLastCalledWith(BAR_TOP);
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

  it('listens to nothing while off', () => {
    useKeysCover(view as never, 0, { on: false });
    react.effects[0]!();

    send('keyboardDidShow', 451);
    expect(react.values).toEqual([0, null]);
  });
});
