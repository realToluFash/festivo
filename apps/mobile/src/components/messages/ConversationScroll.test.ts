// @vitest-environment jsdom
import { act, type RefObject } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { jsx } from 'react/jsx-runtime';
import type {
  LayoutChangeEvent,
  ScrollViewInstance,
  ScrollViewProps,
  ViewProps,
} from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SETTLED_MS } from '../../kit/keyboard.ts';
import { tokens } from '../../theme/tokens.ts';
import { ConversationScroll } from './ConversationScroll.tsx';
import { PushFinished } from './pushFinished.ts';

const native = vi.hoisted(() => ({
  scroll: {} as ScrollViewProps,
  transcript: {} as ViewProps,
  composer: {} as ViewProps,
  views: 0,
  scrollTo: vi.fn(),
  scrollToEnd: vi.fn(),
  pending: undefined as (() => void) | undefined,
}));

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  ScrollView: (props: ScrollViewProps & { ref: RefObject<ScrollViewInstance | null> }) => {
    native.scroll = props;
    Object.assign(props.ref, {
      current: { scrollTo: native.scrollTo, scrollToEnd: native.scrollToEnd },
    });
    return jsx('div', { id: 'transcript', children: props.children });
  },
  View: (props: ViewProps) => {
    if (native.views++ === 0) native.transcript = props;
    else native.composer = props;
    return props.children;
  },
}));

vi.mock('../afterMount.ts', () => ({
  afterMount: (land: () => void) => {
    native.pending = land;
    return () => {
      if (native.pending === land) native.pending = undefined;
    };
  },
}));

function finishFrame() {
  const pending = native.pending;
  native.pending = undefined;
  pending?.();
}

function layout(y: number, height: number): LayoutChangeEvent {
  return { nativeEvent: { layout: { x: 0, y, width: 375, height } } } as LayoutChangeEvent;
}

function scrollToOffset(y: number, contentHeight = 1500, viewportHeight = 500) {
  native.scroll.onScroll?.({
    nativeEvent: {
      contentOffset: { x: 0, y },
      contentSize: { width: 375, height: contentHeight },
      layoutMeasurement: { width: 375, height: viewportHeight },
    },
  } as Parameters<NonNullable<ScrollViewProps['onScroll']>>[0]);
}

function openConversation(
  whole: boolean,
  options?: Partial<
    Pick<
      Parameters<typeof ConversationScroll>[0],
      'openAtReply' | 'onReplyVisible' | 'reply' | 'typing' | 'viewport'
    >
  >,
) {
  native.views = 0;
  renderToStaticMarkup(
    jsx(ConversationScroll, {
      whole,
      header: null,
      reply: null,
      children: null,
      ...options,
    }),
  );
  native.scroll.onLayout?.(layout(0, 500));
}

describe('ConversationScroll', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    native.pending = undefined;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('lands a pinned tap conversation vertically when the transcript is wider than the viewport', () => {
    openConversation(false, { openAtReply: true });
    finishFrame();
    expect(native.scrollTo).not.toHaveBeenCalled();

    native.scroll.onContentSizeChange?.(600, 1200);
    finishFrame();
    native.scroll.onLayout?.(layout(0, 400));
    finishFrame();
    native.scroll.onScrollBeginDrag?.(
      {} as Parameters<NonNullable<ScrollViewProps['onScrollBeginDrag']>>[0],
    );
    native.scroll.onContentSizeChange?.(600, 1500);
    finishFrame();

    expect(native.scrollTo.mock.calls).toEqual([
      [{ y: 700, animated: false }],
      [{ y: 800, animated: false }],
    ]);
    expect(native.scrollToEnd).not.toHaveBeenCalled();
  });

  it('reopens at the answer lines, keeps the input mounted and lets the host scroll back', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const container = document.createElement('div');
    const root = createRoot(container);
    const render = (keysUp: boolean) =>
      act(() =>
        root.render(
          jsx(ConversationScroll, {
            whole: false,
            header: null,
            reply: jsx('footer', {
              children: [
                keysUp ? null : 'Refusal',
                jsx('textarea', { defaultValue: 'draft' }, 'answer'),
              ],
            }),
            replyLines: keysUp ? 'Refusal' : null,
            children: 'SMS · Não enviado · Enviou STOP por SMS',
          }),
        ),
      );
    const drag = () =>
      native.scroll.onScrollBeginDrag?.(
        {} as Parameters<NonNullable<ScrollViewProps['onScrollBeginDrag']>>[0],
      );

    try {
      render(false);
      const field = container.querySelector('textarea');
      const transcript = container.querySelector('#transcript');
      native.scroll.onLayout?.(layout(0, 500));
      native.scroll.onContentSizeChange?.(375, 1100);
      finishFrame();
      drag();
      native.scrollTo.mockClear();

      render(true);
      native.scroll.onLayout?.(layout(0, 240));
      native.scroll.onContentSizeChange?.(375, 1200);
      finishFrame();

      expect(transcript?.textContent).toBe('SMS · Não enviado · Enviou STOP por SMSRefusal');
      expect(container.querySelector('textarea')).toBe(field);
      expect(field?.value).toBe('draft');
      expect(native.scroll.keyboardDismissMode).toBe('none');
      expect(native.scrollTo).toHaveBeenCalledExactlyOnceWith({ y: 960, animated: false });

      drag();
      native.scroll.onContentSizeChange?.(375, 1300);
      finishFrame();
      expect(native.scrollTo).toHaveBeenCalledTimes(1);

      render(false);
      expect(container.querySelector('textarea')).toBe(field);
      expect(transcript?.textContent).toBe('SMS · Não enviado · Enviou STOP por SMS');
    } finally {
      act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  });

  it('keeps the transcript foot in view when the header and transcript grow after landing', () => {
    openConversation(true);
    finishFrame();
    expect(native.scrollTo).not.toHaveBeenCalled();

    native.transcript.onLayout?.(layout(100, 1000));
    finishFrame();
    scrollToOffset(600 + tokens.spaceLg - 0.5);
    native.transcript.onLayout?.(layout(160, 1050));
    finishFrame();

    expect(native.scrollTo.mock.calls).toEqual([
      [{ y: 600 + tokens.spaceLg, animated: false }],
      [{ y: 710 + tokens.spaceLg, animated: false }],
    ]);
  });

  it('opens a long tap conversation at the vertical reply offset through late layout', () => {
    openConversation(true, { openAtReply: true });
    native.transcript.onLayout?.(layout(100, 1000));
    finishFrame();
    expect(native.scrollTo).not.toHaveBeenCalled();

    native.scroll.onContentSizeChange?.(375, 1250);
    finishFrame();
    expect(native.scrollTo).toHaveBeenCalledExactlyOnceWith({ y: 750, animated: false });
    scrollToOffset(0, 1250);
    scrollToOffset(750, 1250);

    native.scroll.onContentSizeChange?.(375, 1320);
    scrollToOffset(750, 1250);
    scrollToOffset(0, 1250);
    scrollToOffset(0, 1320);
    finishFrame();
    scrollToOffset(820, 1320);
    finishFrame();
    scrollToOffset(300, 1320);
    native.scroll.onContentSizeChange?.(375, 1400);
    finishFrame();

    expect(native.scrollTo.mock.calls).toEqual([
      [{ y: 750, animated: false }],
      [{ y: 820, animated: false }],
    ]);
    expect(native.scrollToEnd).not.toHaveBeenCalled();
  });

  it('waits for the tap composer and retries an opening scroll the native view missed', () => {
    openConversation(true, { openAtReply: true, reply: 'Write your answer' });
    native.scroll.onContentSizeChange?.(375, 1500);
    finishFrame();
    expect(native.scrollTo).not.toHaveBeenCalled();

    native.composer.onLayout?.(layout(1300, 200));
    finishFrame();
    scrollToOffset(0);
    finishFrame();
    scrollToOffset(1000);
    finishFrame();

    expect(native.scrollTo.mock.calls).toEqual([
      [{ y: 1000, animated: false }],
      [{ y: 1000, animated: false }],
    ]);
  });

  it('lands on the measured composer during a warm push and hands off focus afterwards', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const root = createRoot(document.createElement('div'));
    const onReplyVisible = vi.fn();
    const render = (finished: boolean) =>
      act(() => {
        native.views = 0;
        root.render(
          jsx(PushFinished.Provider, {
            value: finished,
            children: jsx(ConversationScroll, {
              whole: true,
              openAtReply: true,
              onReplyVisible,
              header: null,
              reply: 'Write your answer',
              children: 'WhatsApp · Read',
            }),
          }),
        );
      });

    try {
      render(false);
      native.scroll.onLayout?.(layout(0, 500));
      native.scroll.onContentSizeChange?.(375, 1300);
      native.scroll.onTouchStart?.(
        {} as Parameters<NonNullable<ScrollViewProps['onTouchStart']>>[0],
      );
      native.composer.onLayout?.(layout(1300, 200));
      finishFrame();
      expect(native.scrollTo).toHaveBeenCalledExactlyOnceWith({ y: 1000, animated: false });
      scrollToOffset(800, 1300);
      scrollToOffset(1000);
      finishFrame();
      native.scroll.onTouchStart?.(
        {} as Parameters<NonNullable<ScrollViewProps['onTouchStart']>>[0],
      );
      scrollToOffset(0);
      expect(onReplyVisible).not.toHaveBeenCalled();

      native.scroll.onContentSizeChange?.(375, 1500);
      finishFrame();
      expect(onReplyVisible).not.toHaveBeenCalled();

      render(true);
      finishFrame();
      expect(native.scrollTo).toHaveBeenCalledTimes(3);
      scrollToOffset(1000);
      native.scroll.onTouchStart?.(
        {} as Parameters<NonNullable<ScrollViewProps['onTouchStart']>>[0],
      );
      scrollToOffset(0);
      expect(onReplyVisible).not.toHaveBeenCalled();
      finishFrame();
      expect(native.scrollTo).toHaveBeenCalledTimes(4);
      scrollToOffset(1000);
      expect(onReplyVisible).not.toHaveBeenCalled();
      finishFrame();
      expect(onReplyVisible).toHaveBeenCalledTimes(1);
    } finally {
      act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  });

  it('can still land at the composer after a reset outlasts the opening retry', () => {
    const onReplyVisible = vi.fn();
    openConversation(true, { openAtReply: true, reply: 'Write your answer', onReplyVisible });
    native.scroll.onContentSizeChange?.(375, 1500);
    native.composer.onLayout?.(layout(1300, 200));
    finishFrame();
    scrollToOffset(1000);
    scrollToOffset(0);
    finishFrame();
    finishFrame();
    expect(onReplyVisible).not.toHaveBeenCalled();

    native.scroll.onTouchStart?.({} as Parameters<NonNullable<ScrollViewProps['onTouchStart']>>[0]);
    native.composer.onLayout?.(layout(1300, 320));
    finishFrame();
    expect(native.scrollTo).toHaveBeenLastCalledWith({ y: 1120, animated: false });
    scrollToOffset(1120, 1620);
    finishFrame();
    expect(onReplyVisible).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])(
    'checks for a late native reset after an acknowledged landing (reset event: %s)',
    (reportsReset) => {
      const onReplyVisible = vi.fn();
      openConversation(true, { openAtReply: true, reply: 'Write your answer', onReplyVisible });
      native.scroll.onContentSizeChange?.(375, 1500);
      native.composer.onLayout?.(layout(1300, 200));
      finishFrame();
      scrollToOffset(1000);
      finishFrame();
      onReplyVisible.mockClear();

      if (reportsReset) scrollToOffset(0);
      vi.advanceTimersByTime(SETTLED_MS);
      expect(native.scrollTo.mock.calls).toEqual([
        [{ y: 1000, animated: false }],
        [{ y: 1000, animated: false }],
      ]);
      expect(onReplyVisible).not.toHaveBeenCalled();
      scrollToOffset(1000);
      expect(onReplyVisible).toHaveBeenCalledTimes(1);

      native.scroll.onScrollBeginDrag?.(
        {} as Parameters<NonNullable<ScrollViewProps['onScrollBeginDrag']>>[0],
      );
      scrollToOffset(0);
      native.scroll.onContentSizeChange?.(375, 1620);
      finishFrame();
      vi.advanceTimersByTime(SETTLED_MS);
      expect(native.scrollTo).toHaveBeenCalledTimes(2);
    },
  );

  it('hands the scroll to the host if they drag back to the top during the opening check', () => {
    openConversation(true, { openAtReply: true, reply: 'Write your answer' });
    native.scroll.onContentSizeChange?.(375, 1500);
    native.composer.onLayout?.(layout(1300, 200));
    finishFrame();
    scrollToOffset(1000);
    finishFrame();

    native.scroll.onScrollBeginDrag?.(
      {} as Parameters<NonNullable<ScrollViewProps['onScrollBeginDrag']>>[0],
    );
    scrollToOffset(0);
    vi.advanceTimersByTime(SETTLED_MS);
    expect(native.scrollTo).toHaveBeenCalledExactlyOnceWith({ y: 1000, animated: false });
  });

  it('reaches a composer that grows before another scroll content-size event arrives', () => {
    const onReplyVisible = vi.fn();
    openConversation(true, { openAtReply: true, reply: 'Write your answer', onReplyVisible });
    native.scroll.onContentSizeChange?.(375, 1500);
    native.composer.onLayout?.(layout(1300, 200));
    finishFrame();
    native.composer.onLayout?.(layout(1300, 320));
    scrollToOffset(1000);
    expect(onReplyVisible).not.toHaveBeenCalled();
    finishFrame();
    expect(native.scrollTo).toHaveBeenLastCalledWith({ y: 1120, animated: false });
    scrollToOffset(1120, 1620);
    finishFrame();
    expect(onReplyVisible).toHaveBeenCalledTimes(1);
  });

  it.each([
    { touch: 'before composer growth', finalOffset: 280 },
    { touch: 'after composer growth', finalOffset: 368.3 },
  ] as const)('keeps the reported position on touch $touch', ({ touch, finalOffset }) => {
    openConversation(true, { openAtReply: true, reply: 'Write your answer' });
    const viewportHeight = 778;
    const touchTranscript = () =>
      native.scroll.onTouchStart?.(
        {} as Parameters<NonNullable<ScrollViewProps['onTouchStart']>>[0],
      );

    native.scroll.onLayout?.(layout(0, viewportHeight));
    native.scroll.onContentSizeChange?.(375, 1058);
    native.composer.onLayout?.(layout(897.6, 160.3));
    finishFrame();
    scrollToOffset(280, 1058, viewportHeight);
    finishFrame();
    expect(native.scrollTo).toHaveBeenCalledExactlyOnceWith({ y: 280, animated: false });

    if (touch === 'before composer growth') touchTranscript();
    native.composer.onLayout?.(layout(897.6, 248.7));
    native.scroll.onContentSizeChange?.(375, 1146.3);
    finishFrame();

    if (touch === 'after composer growth') {
      scrollToOffset(368.3, 1146.3, viewportHeight);
      finishFrame();
      touchTranscript();
    }
    vi.advanceTimersByTime(SETTLED_MS);

    expect(native.scrollTo).toHaveBeenCalledTimes(touch === 'before composer growth' ? 1 : 2);
    expect(native.scrollTo.mock.lastCall?.[0].y).toBeCloseTo(finalOffset);
  });

  it('hands off focus when the whole reply fits without a scroll event', () => {
    const onReplyVisible = vi.fn();
    openConversation(true, { openAtReply: true, onReplyVisible });
    native.scroll.onContentSizeChange?.(375, 400);
    expect(onReplyVisible).not.toHaveBeenCalled();
    finishFrame();
    expect(onReplyVisible).toHaveBeenCalledTimes(1);
  });

  it('cancels a pending opening retry when the host starts scrolling back', () => {
    openConversation(true, { openAtReply: true, reply: 'Write your answer' });
    native.scroll.onContentSizeChange?.(375, 1500);
    native.composer.onLayout?.(layout(1300, 200));
    finishFrame();

    native.scroll.onScrollBeginDrag?.(
      {} as Parameters<NonNullable<ScrollViewProps['onScrollBeginDrag']>>[0],
    );
    finishFrame();
    expect(native.scrollTo).toHaveBeenCalledExactlyOnceWith({ y: 1000, animated: false });
  });

  it('keeps settling when a conversation without a reply clamps the landing offset', () => {
    openConversation(true);
    native.transcript.onLayout?.(layout(100, 1000));
    finishFrame();
    scrollToOffset(610, 1110);
    native.transcript.onLayout?.(layout(160, 1050));
    finishFrame();

    expect(native.scrollTo).toHaveBeenLastCalledWith({
      y: 710 + tokens.spaceLg,
      animated: false,
    });
  });

  it('leaves the host’s position alone once they touch the whole conversation', () => {
    openConversation(true);
    native.transcript.onLayout?.(layout(100, 1000));
    finishFrame();
    native.transcript.onLayout?.(layout(160, 1050));
    native.scroll.onTouchStart?.({} as Parameters<NonNullable<ScrollViewProps['onTouchStart']>>[0]);
    finishFrame();
    native.scroll.onLayout?.(layout(0, 300));
    finishFrame();

    expect(native.scrollTo).toHaveBeenCalledExactlyOnceWith({
      y: 600 + tokens.spaceLg,
      animated: false,
    });
  });

  it('keeps a scroll without a touch or drag through later layout changes', () => {
    openConversation(true);
    native.transcript.onLayout?.(layout(100, 1000));
    finishFrame();
    scrollToOffset(600 + tokens.spaceLg);
    native.transcript.onLayout?.(layout(160, 1050));
    scrollToOffset(300);
    finishFrame();
    native.scroll.onContentSizeChange?.(375, 1500);
    finishFrame();

    expect(native.scrollTo).toHaveBeenCalledExactlyOnceWith({
      y: 600 + tokens.spaceLg,
      animated: false,
    });
  });

  it('keeps a VoiceOver scroll before the transcript landing offset is reported', () => {
    openConversation(true);
    native.transcript.onLayout?.(layout(100, 1000));
    finishFrame();
    scrollToOffset(300);
    native.transcript.onLayout?.(layout(160, 1050));
    finishFrame();

    expect(native.scrollTo).toHaveBeenCalledExactlyOnceWith({
      y: 600 + tokens.spaceLg,
      animated: false,
    });
  });

  it('brings the composer foot back above the keys each time it grows while typing (sc-193359)', () => {
    const heard = vi.fn();
    openConversation(true, { typing: true, viewport: heard });
    native.transcript.onLayout?.(layout(100, 1000));
    finishFrame();
    native.composer.onLayout?.(layout(1100, 200));
    finishFrame();

    expect(heard).toHaveBeenCalledWith(500);
    expect(native.scrollTo).toHaveBeenLastCalledWith({
      y: 800 + tokens.spaceMd,
      animated: false,
    });

    scrollToOffset(0);
    native.composer.onLayout?.(layout(1100, 200));
    finishFrame();
    expect(native.scrollTo).toHaveBeenCalledTimes(2);

    native.composer.onLayout?.(layout(1100, 240));
    finishFrame();
    expect(native.scrollTo).toHaveBeenLastCalledWith({
      y: 840 + tokens.spaceMd,
      animated: false,
    });
  });

  it('leaves the scroll alone when the composer grows with the keys down', () => {
    openConversation(true, { typing: false });
    native.transcript.onLayout?.(layout(100, 1000));
    finishFrame();
    native.composer.onLayout?.(layout(1100, 400));
    finishFrame();

    expect(native.scrollTo).toHaveBeenCalledExactlyOnceWith({
      y: 600 + tokens.spaceLg,
      animated: false,
    });
  });
});
