import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { tokens } from '../theme/tokens.ts';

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

const reader = vi.hoisted(() => ({ on: true as boolean | null }));
vi.mock('./screenReaderNow.ts', () => ({ screenReaderNow: () => reader.on }));

const { answerIntoView, bringIntoView, checkedIntoView, followIntoView, openerIntoSight } =
  await import('./intoView.ts');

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

describe('bringing a target into view between overlaid bars', () => {
  it.each([
    { offset: 860, expected: FIELD_Y - 100 - tokens.spaceLg },
    { offset: 750, expected: null },
    { offset: 400, expected: FIELD_Y + 80 + tokens.spaceLg - (600 - 60) },
  ])('uses the exposed viewport at scroll offset $offset', ({ offset, expected }) => {
    const { scroll, field, scrollTo } = scrollView();
    scroll.offset.current = offset;
    const measured = vi.fn();

    bringIntoView(
      { ...scroll, topInset: 100, bottomInset: 60 } as never,
      field as never,
      false,
      {},
      measured,
    );

    expect(measured).toHaveBeenCalledExactlyOnceWith({ to: expected });
    if (expected == null) expect(scrollTo).not.toHaveBeenCalled();
    else expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ y: expected, animated: false });
  });
});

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

describe('a note answering a tap on a code screen (sc-149434)', () => {
  const NOTE = { y: 900, height: 60 };

  function codeScreen({ offset = 0, height = NOTE.height, jumps = false } = {}) {
    const { scroll, scrollTo } = scrollView();
    const answering = vi.fn();
    scroll.offset.current = offset;
    scrollTo.mockImplementation(({ y }: { y: number }) => {
      scroll.offset.current = y;
    });
    const note = {
      measureLayout: (
        _in: unknown,
        done: (x: number, y: number, w: number, h: number) => void,
      ): void => done(0, NOTE.y, 400, height),
    };
    const answer = (given: unknown = {}) =>
      answerIntoView(
        { ...scroll, answering, jumps: { current: jumps } } as never,
        () => note as never,
        given,
      );

    return { scroll, scrollTo, answering, answer };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    native.keyboard.isVisible.mockReturnValue(true);
    native.keyboard.metrics.mockReturnValue({ screenY: 400, height: 200 } as never);
  });

  afterEach(() => {
    native.keyboard.isVisible.mockReturnValue(false);
    native.keyboard.metrics.mockReturnValue(undefined);
    vi.useRealTimers();
  });

  it('comes wholly above the keys, once', () => {
    const { scroll, scrollTo, answer } = codeScreen();
    answer();
    vi.runAllTimers();

    expect(scrollTo).toHaveBeenCalledOnce();
    expect(NOTE.y + NOTE.height - scroll.offset.current).toBeLessThanOrEqual(400);
    expect(scroll.offset.current).toBeLessThan(NOTE.y);
  });

  it('is not pulled back once scrolled away, and comes back for a second answer', () => {
    const { scroll, scrollTo, answer } = codeScreen();
    const stop = answer();
    vi.runAllTimers();
    scrollTo.mockClear();

    scroll.offset.current = 0;
    scroll.resized.forEach((resized) => resized());
    vi.runAllTimers();
    expect(scrollTo).not.toHaveBeenCalled();

    stop();
    answer();
    expect(scrollTo).toHaveBeenCalledOnce();
  });

  it('leaves the scroll alone when its note mounts again with the same answer', () => {
    const { scroll, scrollTo, answering, answer } = codeScreen();
    const refused = { kind: 'wrong' };
    answer(refused)();
    scroll.offset.current = 0;
    scrollTo.mockClear();
    answering.mockClear();

    answer(refused);
    vi.runAllTimers();
    expect(scrollTo).not.toHaveBeenCalled();
    expect(answering).not.toHaveBeenCalled();

    answer({ kind: 'wrong' });
    expect(scrollTo).toHaveBeenCalledOnce();
  });

  it('comes into view at each mount when it carries no answer', () => {
    const { scroll, scrollTo, answer } = codeScreen();
    answer(null)();
    scroll.offset.current = 0;
    answer(null);

    expect(scrollTo).toHaveBeenCalledTimes(2);
  });

  it('does not scroll when already in sight', () => {
    const { scrollTo, answer } = codeScreen({ offset: 700 });
    answer();
    vi.runAllTimers();

    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('rests its first line at the top when taller than the room', () => {
    const { scroll, answer } = codeScreen({ height: 500 });
    answer();
    vi.runAllTimers();

    expect(scroll.offset.current).toBe(NOTE.y - tokens.spaceLg);
  });

  it('jumps where the scroll says so, and says when it is done', () => {
    const { scrollTo, answering, answer } = codeScreen({ jumps: true });
    answer();
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ animated: false }));
    expect(answering.mock.calls).toEqual([[true]]);

    vi.runAllTimers();
    expect(answering.mock.calls).toEqual([[true], [false]]);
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

describe('A closing sheet’s opener scrolled out of sight (sc-215894)', () => {
  it.each([true, false, null])('comes into sight at once only with TalkBack on: %s', (on) => {
    reader.on = on;
    const { scroll, field, scrollTo } = scrollView();

    openerIntoSight(scroll as never, field as never);

    if (on === true)
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({
        y: FIELD_Y + 80 + tokens.spaceLg - 600,
        animated: false,
      });
    else expect(scrollTo).not.toHaveBeenCalled();
  });

  it('is asked for on each way the phone’s Queue sheet closes', () => {
    const tab = readFileSync(join('src', 'components', 'ServiceTab.tsx'), 'utf8');

    expect(tab).toContain('onClose: closeQueue,');
    expect(tab).toMatch(
      /function closeQueue\(\): void \{\s+setQueueSheet\(null\);\s+openerIntoSight\(/u,
    );
  });
});
