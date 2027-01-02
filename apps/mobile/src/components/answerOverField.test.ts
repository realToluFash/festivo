import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({
  cleanups: [] as (() => void)[],
  heard: new Map<string, Set<() => void>>(),
}));

vi.mock('react', () => ({
  useRef: <T>(current: T) => ({ current }),
  useCallback: <T>(callback: T) => callback,
  useEffect: (effect: () => (() => void) | undefined) => {
    const cleanup = effect();
    if (cleanup != null) native.cleanups.push(cleanup);
  },
}));
vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  codegenNativeCommands: () => ({}),
  Keyboard: {
    isVisible: () => true,
    metrics: () => ({ screenY: 250, height: 350 }),
    addListener: (event: string, listener: () => void) => {
      const listeners = native.heard.get(event) ?? new Set();
      native.heard.set(event, listeners.add(listener));
      return { remove: () => listeners.delete(listener) };
    },
  },
}));
vi.mock('./screenReaderNow.ts', () => ({ screenReaderNow: () => null }));

const { fieldChecked, fieldFocused, fieldReshaped } = await import('./focusedField.ts');
const { useFocusedFieldInSight } = await import('./focusedFieldInSight.ts');
const { answerIntoView } = await import('./intoView.ts');

const ROOM = 250;

function at(y: number, height: number) {
  return {
    measureLayout: (_in: unknown, done: (x: number, y: number, w: number, h: number) => void) =>
      done(0, y, 400, height),
  } as never;
}

describe('a note above the code field, the keys up in the field (sc-149434)', () => {
  const note = at(60, 60);
  const field = at(400, 80);
  const offset = { current: 0 };
  const scrolls: number[] = [];
  let resized: () => void;
  let scroll: Parameters<typeof answerIntoView>[0];

  beforeEach(() => {
    vi.useFakeTimers();
    let answers = 0;
    const content = {};
    const ref = {
      current: {
        getInnerViewRef: () => content,
        getNativeScrollRef: () => ({
          measureInWindow: (done: (x: number, y: number, w: number, h: number) => void) =>
            done(0, 0, 400, ROOM),
        }),
        scrollTo: ({ y }: { y: number }) => {
          scrolls.push(y);
          offset.current = y;
        },
      },
    };
    scroll = {
      ref,
      offset,
      origin: { current: 0 },
      resized: new Set(),
      scrolled: new Set(),
      jumps: { current: false },
      answering: (on: boolean) => {
        answers += on ? 1 : -1;
      },
      answeringNow: () => answers > 0,
    } as never;
    ({ resized } = useFocusedFieldInSight(
      ref as never,
      offset,
      scroll.origin,
      scroll.answeringNow,
    ));
    offset.current = 0;
    fieldFocused(field);
    scrolls.length = 0;
  });

  afterEach(() => {
    native.cleanups.splice(0).forEach((cleanup) => cleanup());
    fieldFocused(null);
    vi.useRealTimers();
  });

  it('scrolls once, to the note, as it moves the field down and the scroll view resizes', () => {
    const stop = answerIntoView(scroll, () => note, {});
    fieldReshaped(field);
    resized();
    scroll.resized.forEach((follow) => follow());
    vi.runAllTimers();

    expect(scrolls).toHaveLength(1);
    expect(offset.current).toBeLessThanOrEqual(60);
    stop();
  });

  it('gives way to the field a check names, its error above the keys, and stays there', () => {
    const stop = answerIntoView(scroll, () => note, {});
    fieldChecked(true);
    fieldReshaped(field);
    vi.runAllTimers();

    expect(scrolls).toHaveLength(2);
    expect(400 + 80 - offset.current).toBeLessThanOrEqual(ROOM);
    stop();
  });
});
