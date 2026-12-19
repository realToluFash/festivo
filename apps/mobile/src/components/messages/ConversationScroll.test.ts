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
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { tokens } from '../../theme/tokens.ts';
import { ConversationScroll } from './ConversationScroll.tsx';

const native = vi.hoisted(() => ({
  scroll: {} as ScrollViewProps,
  transcript: {} as ViewProps,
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
    native.transcript = props;
    return props.children;
  },
}));

vi.mock('../afterMount.ts', () => ({
  afterMount: (land: () => void) => {
    native.pending = land;
    return () => {
      native.pending = undefined;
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

function scrollToOffset(y: number, contentHeight = 1500) {
  native.scroll.onScroll?.({
    nativeEvent: {
      contentOffset: { x: 0, y },
      contentSize: { width: 375, height: contentHeight },
      layoutMeasurement: { width: 375, height: 500 },
    },
  } as Parameters<NonNullable<ScrollViewProps['onScroll']>>[0]);
}

function openConversation(whole: boolean) {
  renderToStaticMarkup(
    jsx(ConversationScroll, { whole, header: null, reply: null, children: null }),
  );
  native.scroll.onLayout?.(layout(0, 500));
}

describe('ConversationScroll', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    native.pending = undefined;
  });

  it('settles the pinned transcript after viewport or content layout until the host scrolls', () => {
    openConversation(false);
    finishFrame();
    native.scroll.onContentSizeChange?.(375, 1200);
    finishFrame();
    native.scroll.onScrollBeginDrag?.(
      {} as Parameters<NonNullable<ScrollViewProps['onScrollBeginDrag']>>[0],
    );
    native.scroll.onContentSizeChange?.(375, 1500);
    finishFrame();

    expect(native.scrollToEnd).toHaveBeenCalledTimes(2);
    expect(native.scrollTo).not.toHaveBeenCalled();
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
      finishFrame();
      drag();
      native.scrollToEnd.mockClear();

      render(true);
      native.scroll.onLayout?.(layout(0, 240));
      finishFrame();

      expect(transcript?.textContent).toBe('SMS · Não enviado · Enviou STOP por SMSRefusal');
      expect(container.querySelector('textarea')).toBe(field);
      expect(field?.value).toBe('draft');
      expect(native.scroll.keyboardDismissMode).toBe('none');
      expect(native.scrollToEnd).toHaveBeenCalledExactlyOnceWith({ animated: false });

      drag();
      native.scroll.onContentSizeChange?.(375, 1200);
      finishFrame();
      expect(native.scrollToEnd).toHaveBeenCalledTimes(1);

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
});
