import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({
  keyboard: {
    isVisible: vi.fn(() => false),
    metrics: vi.fn(() => undefined),
    addListener: vi.fn(() => ({ remove: () => {} })),
  },
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Keyboard: native.keyboard,
  codegenNativeCommands: () => ({}),
}));

const { checkedIntoView, followIntoView } = await import('./intoView.ts');

const FIELD_Y = 900;

function scrollView() {
  const scrollTo = vi.fn();
  const scrolled = new Set<(y: number) => void>();
  const content = {};
  const scroll = {
    ref: {
      current: {
        getInnerViewRef: () => content,
        getNativeScrollRef: () => ({
          measureInWindow: (done: (x: number, y: number, w: number, h: number) => void) =>
            done(0, 0, 400, 600),
        }),
        scrollTo,
      },
    },
    resized: new Set<() => void>(),
    checkedLifts: new Set<() => void>(),
    offset: { current: 0 },
    origin: { current: 0 },
    scrolled,
  };
  const field = {
    measureLayout: (
      _in: unknown,
      done: (x: number, y: number, w: number, h: number) => void,
    ): void => done(0, FIELD_Y, 400, 80),
  };

  return { scroll, field, scrollTo, scrolled };
}

describe('a refused field brought into view under a screen reader jumps (sc-43907)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('scrolls at once and moves on as the scroll is asked, not as it lands', () => {
    const { scroll, field, scrollTo } = scrollView();
    const inView = vi.fn(() => {
      expect(scrollTo).toHaveBeenCalledOnce();
    });

    const stop = followIntoView(scroll as never, () => field as never, { inView, jump: true });

    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ animated: false }));
    expect(inView).toHaveBeenCalledOnce();
    stop();
  });

  it('glides, and moves on only once the scroll has landed, with no screen reader', () => {
    const { scroll, field, scrollTo, scrolled } = scrollView();
    const inView = vi.fn();

    const stop = followIntoView(scroll as never, () => field as never, { inView });

    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ animated: true }));
    expect(inView).not.toHaveBeenCalled();
    const { y } = scrollTo.mock.calls[0]![0] as { y: number };
    scrolled.forEach((landed) => landed(y));
    expect(inView).toHaveBeenCalledOnce();
    stop();
  });
});

describe('a field a check refuses on the event step, with its lift group mounted (sc-97734, pm 2 Dec)', () => {
  const shows = new Map<string, () => void>();

  beforeEach(() => {
    vi.useFakeTimers();
    shows.clear();
    native.keyboard.addListener.mockImplementation(((name: string, heard: () => void) => {
      shows.set(name, heard);
      return { remove: () => shows.delete(name) };
    }) as never);
  });

  afterEach(() => {
    native.keyboard.isVisible.mockReturnValue(false);
    native.keyboard.addListener.mockImplementation(() => ({ remove: () => {} }));
    vi.useRealTimers();
  });

  it('scrolls the field into view with no on-screen keys, where the group moves nothing', () => {
    const { scroll, field, scrollTo } = scrollView();
    const lift = vi.fn();
    scroll.checkedLifts.add(lift);

    const stop = checkedIntoView(scroll as never, field as never);

    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ y: expect.any(Number) }));
    expect(lift).not.toHaveBeenCalled();
    stop();
  });

  it('leaves the scroll to the group with the keys up', () => {
    native.keyboard.isVisible.mockReturnValue(true);
    const { scroll, field, scrollTo } = scrollView();
    const lift = vi.fn();
    scroll.checkedLifts.add(lift);

    checkedIntoView(scroll as never, field as never);

    expect(lift).toHaveBeenCalledOnce();
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('makes no scroll to the whole box once the keys arrive, so the group keeps what it lifted', () => {
    const { scroll, field, scrollTo } = scrollView();
    scroll.checkedLifts.add(vi.fn());
    const stop = checkedIntoView(scroll as never, field as never);
    scrollTo.mockClear();

    native.keyboard.isVisible.mockReturnValue(true);
    shows.get('keyboardDidShow')?.();
    vi.runAllTimers();

    expect(scrollTo).not.toHaveBeenCalled();
    stop();
  });
});
