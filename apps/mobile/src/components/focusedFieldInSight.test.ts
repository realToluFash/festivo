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

const { fieldFocused, fieldListed, fieldReshaped, fieldTyped, fieldUnlisted, picksHeld } =
  await import('./focusedField.ts');
const { useFocusedFieldInSight } = await import('./focusedFieldInSight.ts');

const field = { name: 'title' } as unknown as ViewInstance;

describe('the focused field while an answer comes into view (sc-149434)', () => {
  let answering = true;
  let resized: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    answering = true;
    keys.top = 600;
    ({ resized } = useFocusedFieldInSight(
      { current: null },
      { current: 0 },
      undefined,
      () => answering,
    ));
    fieldFocused(field);
    brought.mockClear();
  });

  afterEach(() => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
    fieldFocused(null);
    vi.useRealTimers();
  });

  it('is not brought back over the answer as the keys rise or the scroll view shrinks', () => {
    keyboard.get('keyboardDidShow')?.();
    resized();
    vi.advanceTimersByTime(1000);

    expect(brought).not.toHaveBeenCalled();
  });

  it('comes back at the next digit, and follows the keys again once the answer is in', () => {
    fieldTyped();
    expect(brought).toHaveBeenCalledOnce();

    answering = false;
    keyboard.get('keyboardDidShow')?.();
    expect(brought).toHaveBeenCalledTimes(2);
  });

  it('is not brought back over the answer as the note mounting above moves it, and follows again after', () => {
    fieldReshaped(field);
    expect(brought).not.toHaveBeenCalled();

    answering = false;
    fieldReshaped(field);
    expect(brought).toHaveBeenCalledOnce();
  });
});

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
  const box = { name: 'address box' } as unknown as ViewInstance;
  const first = { name: 'first suggestion' } as unknown as ViewInstance;
  const offset = { current: 0 };
  let sight: ReturnType<typeof useFocusedFieldInSight>;

  beforeEach(() => {
    vi.useFakeTimers();
    keys.top = 600;
    sight = useFocusedFieldInSight({ current: null }, offset);
    fieldFocused(field);
    brought.mockClear();
    listedIn.mockClear();
  });

  afterEach(() => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
    fieldFocused(null);
    vi.useRealTimers();
  });

  it('brings the field, its box and its first suggestion into view, saying whether the list is new', () => {
    fieldListed(box, first, true);

    expect(listedIn).toHaveBeenCalledOnce();
    expect(listedIn.mock.calls[0]?.[0]).toMatchObject({ offset });
    expect(listedIn.mock.calls[0]?.slice(1)).toEqual([field, box, first, true]);
  });

  it('rests the list once more after Android lays it out late, unless a finger has come since', () => {
    fieldListed(box, first, true);
    vi.advanceTimersByTime(500);
    expect(listedIn).toHaveBeenCalledTimes(2);
    expect(listedIn.mock.calls[1]?.slice(1)).toEqual([field, box, first, true]);

    fieldListed(box, first, false);
    sight.touched(true);
    vi.advanceTimersByTime(500);

    expect(listedIn).toHaveBeenCalledTimes(3);
  });

  it('holds that scroll against the field reshaping as its hint gives way to the list', () => {
    fieldListed(box, first, true);
    fieldReshaped(field);

    expect(brought).not.toHaveBeenCalled();
  });

  it('keeps the rest as more letters are typed, so the next set replaces the list in place', () => {
    fieldListed(box, first, true);
    fieldTyped();
    fieldReshaped(field);

    expect(brought).not.toHaveBeenCalled();
  });

  it('follows the field again as typed in once focus moves on', () => {
    fieldListed(box, first, true);
    fieldFocused(field);
    brought.mockClear();
    fieldTyped();

    expect(brought).toHaveBeenCalledOnce();
  });

  it('moves nothing for a set arriving under a finger on the form, nor as the finger lifts, and the next set comes into view', () => {
    sight.touched(true);
    sight.dragged(true);
    sight.touched(false);
    fieldListed(box, first, false);
    sight.dragged(false);
    fieldReshaped(field);
    fieldTyped();
    vi.advanceTimersByTime(1000);
    expect(listedIn).not.toHaveBeenCalled();
    expect(brought).not.toHaveBeenCalled();

    fieldListed(box, first, false);

    expect(listedIn).toHaveBeenCalledOnce();
    expect(listedIn.mock.calls[0]?.slice(1)).toEqual([field, box, first, true]);

    fieldListed(box, first, false);

    expect(listedIn.mock.calls[1]?.slice(1)).toEqual([field, box, first, false]);
  });

  it('moves nothing for a set arriving as the form glides on from a swipe, the glide ending where it would have, and the next set comes into view', () => {
    sight.touched(true);
    sight.dragged(true);
    sight.dragged(false);
    sight.touched(false);
    sight.glided(true);
    fieldListed(box, first, false);
    vi.advanceTimersByTime(1000);
    expect(listedIn).not.toHaveBeenCalled();

    sight.glided(false);
    expect(listedIn).not.toHaveBeenCalled();
    expect(brought).not.toHaveBeenCalled();

    fieldListed(box, first, false);

    expect(listedIn).toHaveBeenCalledOnce();
    expect(listedIn.mock.calls[0]?.slice(1)).toEqual([field, box, first, true]);
  });

  it('holds no picks while the form glides from a swipe, so a tap stops it and picks', () => {
    fieldListed(box, first, true);
    vi.advanceTimersByTime(600);
    sight.touched(true);
    sight.dragged(true);
    sight.dragged(false);
    sight.touched(false);
    sight.glided(true);
    sight.scrolled();

    expect(picksHeld()).toBe(false);
  });

  it('ends the glide when a finger lands, though the glide never says it ended, and the next set comes into view', () => {
    sight.touched(true);
    sight.dragged(true);
    sight.dragged(false);
    sight.touched(false);
    sight.glided(true);
    sight.touched(true);
    sight.touched(false);

    fieldListed(box, first, false);

    expect(listedIn).toHaveBeenCalledOnce();
  });

  it('counts as a glide only what follows a swipe, not a scroll the screen made', () => {
    sight.glided(true);
    fieldListed(box, first, true);

    expect(listedIn).toHaveBeenCalledOnce();
  });

  it('leaves the form be under a finger or its glide as the suggestions go, and brings the field at the next key', () => {
    fieldListed(box, first, true);
    sight.touched(true);
    sight.dragged(true);
    brought.mockClear();
    fieldUnlisted();
    expect(brought).not.toHaveBeenCalled();

    sight.dragged(false);
    sight.touched(false);
    sight.glided(true);
    fieldListed(box, first, true);
    fieldUnlisted();
    expect(brought).not.toHaveBeenCalled();

    sight.glided(false);
    fieldTyped();
    expect(brought).toHaveBeenCalledOnce();
  });

  it('brings the field back as its suggestions go, the answer to the key that emptied them, and follows it as typed in after', () => {
    fieldListed(box, first, true);
    fieldTyped();
    expect(brought).not.toHaveBeenCalled();

    fieldUnlisted();
    expect(brought).toHaveBeenCalledOnce();

    fieldTyped();
    expect(brought).toHaveBeenCalledTimes(2);
  });

  it('holds the picks while its own scroll to the list moves, until 0.5 s after it rests', () => {
    fieldListed(box, first, true);
    vi.advanceTimersByTime(600);
    sight.scrolled();
    vi.advanceTimersByTime(499);
    expect(picksHeld()).toBe(true);

    vi.advanceTimersByTime(1);
    expect(picksHeld()).toBe(false);

    sight.touched(true);
    sight.scrolled();
    expect(picksHeld()).toBe(false);
  });

  it('is left be with the keys down, or with no field focused', () => {
    keys.top = null;
    fieldListed(box, first, true);
    keys.top = 600;
    fieldFocused(null);
    fieldListed(box, first, true);

    expect(listedIn).not.toHaveBeenCalled();
  });
});

describe('a swipe down the list once it has come to rest, on an iPhone SE (sc-155560)', () => {
  const box = { name: 'address box' } as unknown as ViewInstance;
  const first = { name: 'first suggestion' } as unknown as ViewInstance;
  let sight: ReturnType<typeof useFocusedFieldInSight>;

  const swipe = () => {
    sight.touched(true);
    sight.dragged(true);
    sight.scrolled();
    sight.dragged(false);
    sight.touched(false);
    sight.glided(true);
    sight.scrolled();
    sight.glided(false);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    keys.top = 600;
    sight = useFocusedFieldInSight({ current: null }, { current: 0 });
    fieldFocused(field);
    fieldListed(box, first, true);
    vi.advanceTimersByTime(500);
    sight.scrolled();
    vi.advanceTimersByTime(1000);
    brought.mockClear();
    listedIn.mockClear();
  });

  afterEach(() => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
    fieldFocused(null);
    vi.useRealTimers();
  });

  it('stays where the finger left it for 3 s, as the keys and the field report in', () => {
    swipe();
    keyboard.get('keyboardDidShow')?.();
    fieldReshaped(field);
    vi.advanceTimersByTime(3000);

    expect(listedIn).not.toHaveBeenCalled();
    expect(brought).not.toHaveBeenCalled();
  });

  it('picks the last suggestion tapped after it, and a swipe that starts on a suggestion holds no picks either', () => {
    swipe();
    vi.advanceTimersByTime(1000);
    expect(picksHeld()).toBe(false);

    swipe();
    expect(picksHeld()).toBe(false);
  });

  it('comes back to the rest only with the next set, after one more letter', () => {
    swipe();
    fieldTyped();
    expect(listedIn).not.toHaveBeenCalled();
    expect(brought).not.toHaveBeenCalled();

    fieldListed(box, first, false);
    expect(listedIn).toHaveBeenCalledOnce();
    expect(listedIn.mock.calls[0]?.slice(1)).toEqual([field, box, first, false]);
  });
});
