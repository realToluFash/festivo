import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ViewInstance } from 'react-native';

const keys = vi.hoisted(() => ({ top: null as number | null }));
const brought = vi.hoisted(() => vi.fn());
const listedIn = vi.hoisted(() => vi.fn());
const cleanups = vi.hoisted(() => [] as (() => void)[]);
const keyboard = vi.hoisted(() => new Map<string, () => void>());

vi.mock('react', () => ({
  useRef: <T>(current: T) => ({ current }),
  useCallback: <T>(callback: T) => callback,
  useEffect: (effect: () => (() => void) | undefined) => {
    const cleanup = effect();
    if (cleanup != null) cleanups.push(cleanup);
  },
}));
vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  codegenNativeCommands: () => ({}),
  Keyboard: {
    addListener: (event: string, listener: () => void) => {
      keyboard.set(event, listener);
      return { remove: () => keyboard.delete(event) };
    },
  },
}));
vi.mock('./keyboardWatch.ts', async (importActual) => ({
  ...(await importActual<typeof import('./keyboardWatch.ts')>()),
  keyboardTopNow: () => keys.top,
}));
vi.mock('./intoView.ts', () => ({
  SETTLED_MS: 500,
  bringIntoView: brought,
  bringListIntoView: listedIn,
}));

const { fieldFocused, fieldListed, fieldReshaped, fieldTyped } = await import('./focusedField.ts');
const { useFocusedFieldInSight } = await import('./focusedFieldInSight.ts');

const field = { name: 'title' } as unknown as ViewInstance;

describe('the focused field after Save is answered with a notice (sc-74540)', () => {
  let holdField: () => void;
  let resized: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    keys.top = 600;
    ({ hold: holdField, resized } = useFocusedFieldInSight({ current: null }, { current: 0 }));
    fieldFocused(field);
    brought.mockClear();
  });

  afterEach(() => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
    fieldFocused(null);
    vi.useRealTimers();
  });

  it('comes back above the keys at the first character typed, while the scroll to the top is held', () => {
    holdField();
    fieldTyped();

    expect(brought).toHaveBeenCalledOnce();
    expect(brought.mock.calls[0]?.[1]).toBe(field);
    expect(brought.mock.calls[0]?.[3]).toMatchObject({ aboveKeys: true });
  });

  it('stays where the scroll to the top left it however late it reshapes, and follows again once focus moves (sc-75689)', () => {
    holdField();
    fieldReshaped(field);
    vi.advanceTimersByTime(2000);
    fieldReshaped(field);
    expect(brought).not.toHaveBeenCalled();

    fieldFocused(field);
    expect(brought).toHaveBeenCalledOnce();
    fieldReshaped(field);
    expect(brought).toHaveBeenCalledTimes(2);
  });

  it('comes back above the keys as they rise again after being dropped during the hold', () => {
    holdField();
    keys.top = null;
    keyboard.get('keyboardDidHide')?.();
    keys.top = 600;
    keyboard.get('keyboardDidShow')?.();

    expect(brought).toHaveBeenCalledOnce();
    expect(brought.mock.calls[0]?.[1]).toBe(field);
  });

  it('follows the field again as it reshapes once typed in after the hold', () => {
    holdField();
    fieldTyped();
    fieldReshaped(field);

    expect(brought).toHaveBeenCalledTimes(2);
  });

  it('is left be when typed in with the keys down', () => {
    keys.top = null;
    fieldTyped();

    expect(brought).not.toHaveBeenCalled();
  });

  it('comes above the keys again as the scroll view shrinks under them after they rose (sc-111447)', () => {
    keyboard.get('keyboardDidShow')?.();
    resized();

    expect(brought).toHaveBeenCalledTimes(2);
    expect(brought.mock.calls[1]?.[1]).toBe(field);
    expect(brought.mock.calls[1]?.[3]).toMatchObject({ aboveKeys: true });
  });

  it("comes above the keys once more after Android's own focus scroll has landed at the input's edge (sc-111447)", () => {
    keyboard.get('keyboardDidShow')?.();
    resized();
    vi.advanceTimersByTime(399);
    expect(brought).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(1);

    expect(brought).toHaveBeenCalledTimes(3);
    expect(brought.mock.calls[2]?.[1]).toBe(field);
    expect(brought.mock.calls[2]?.[3]).toMatchObject({ aboveKeys: true, foot: true });
  });

  it('is left be after the focus scroll lands once the screen holds a scroll of its own, or the screen has gone', () => {
    resized();
    holdField();
    vi.advanceTimersByTime(400);
    expect(brought).toHaveBeenCalledOnce();

    fieldTyped();
    resized();
    cleanups.splice(0).forEach((cleanup) => cleanup());
    vi.advanceTimersByTime(400);

    expect(brought).toHaveBeenCalledTimes(3);
  });

  it('is left be as the scroll view resizes while a scroll the screen made is held, or with the keys down', () => {
    holdField();
    resized();
    keys.top = null;
    fieldTyped();
    resized();

    expect(brought).not.toHaveBeenCalled();
  });
});

describe('a screen in its own window (sc-111447)', () => {
  afterEach(() => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
    fieldFocused(null);
  });

  it('reads the keys against the origin its window measured, as the field reshapes', () => {
    keys.top = 600;
    const origin = { current: -24 };
    useFocusedFieldInSight({ current: null }, { current: 0 }, origin);
    fieldFocused(field);
    brought.mockClear();
    origin.current = 24;

    fieldReshaped(field);

    expect(brought.mock.calls[0]?.[0]).toMatchObject({ origin: { current: 24 } });
  });
});

describe('suggestions arriving under the focused field (sc-123666)', () => {
  const first = { name: 'first suggestion' } as unknown as ViewInstance;
  const offset = { current: 0 };

  beforeEach(() => {
    keys.top = 600;
    useFocusedFieldInSight({ current: null }, offset);
    fieldFocused(field);
    brought.mockClear();
    listedIn.mockClear();
  });

  afterEach(() => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
    fieldFocused(null);
  });

  it('brings the field and its first suggestion into view, saying whether the list is new', () => {
    fieldListed(first, true);

    expect(listedIn).toHaveBeenCalledOnce();
    expect(listedIn.mock.calls[0]?.[0]).toMatchObject({ offset });
    expect(listedIn.mock.calls[0]?.slice(1)).toEqual([field, first, true]);
  });

  it('holds that scroll against the field reshaping as its hint gives way to the list', () => {
    fieldListed(first, true);
    fieldReshaped(field);

    expect(brought).not.toHaveBeenCalled();
  });

  it('is left be with the keys down, or with no field focused', () => {
    keys.top = null;
    fieldListed(first, true);
    keys.top = 600;
    fieldFocused(null);
    fieldListed(first, true);

    expect(listedIn).not.toHaveBeenCalled();
  });
});
