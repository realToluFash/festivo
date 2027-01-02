import { type RefObject, useEffect, useRef } from 'react';
import {
  Keyboard,
  type ScrollViewInstance,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';

import { SETTLED_MS } from '../../components/intoView.ts';
import { keyboardTopNow } from '../../components/keyboardWatch.ts';
import { shownAboveKeys } from '../../kit/keyboard.ts';
import { tokens } from '../../theme/tokens.ts';
import { offsetForNew } from './repeatingListRules.ts';

interface Span {
  top: number;
  foot: number;
}

type Measured = Pick<ViewInstance, 'measureLayout'>;
type NewField = Measured & Pick<TextInputInstance, 'isFocused'>;

const spanIn = (content: ViewInstance, view: Measured) =>
  new Promise<Span | null>((found) => {
    view.measureLayout(
      content,
      (_x, top, _width, height) => found({ top, foot: top + height }),
      () => found(null),
    );
  });

/** The page's scroll, and how it brings a field just added over the keys with the rows that follow it. */
export function useListScroll() {
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const stop = useRef(() => {});
  useEffect(() => () => stop.current(), []);

  const bring = async (field: Measured, after: readonly RefObject<ViewInstance | null>[]) => {
    const content = scroll.current?.getInnerViewRef();
    const host = scroll.current?.getNativeScrollRef();
    if (content == null || host == null) return;
    const own = await spanIn(content, field);
    if (own == null) return;
    const rows = await Promise.all(
      after.map(({ current }) => (current == null ? null : spanIn(content, current))),
    );
    host.measureInWindow((_x, y, _width, height) => {
      const to = offsetForNew({
        top: own.top,
        feet: [own.foot, ...rows.flatMap((row) => (row == null ? [] : [row.foot]))],
        offset: offset.current,
        room: shownAboveKeys(keyboardTopNow(0), { y, height }),
        margin: tokens.spaceSm,
      });
      if (to != null) scroll.current?.scrollTo({ y: to, animated: true });
    });
  };

  return {
    scroll,
    onScrolled: (y: number) => {
      offset.current = y;
    },
    /** A finger on the page ends it, so what was scrolled to by hand stays. */
    onTouched: () => stop.current(),
    showNew: (field: NewField, after: readonly RefObject<ViewInstance | null>[]) => {
      stop.current();
      const again = () => void bring(field, after);
      let settled = setTimeout(again, SETTLED_MS);
      const keys = Keyboard.addListener('keyboardDidShow', () => {
        if (!field.isFocused()) return stop.current();
        again();
        // The system's own scroll to the field can land after this one.
        clearTimeout(settled);
        settled = setTimeout(() => {
          again();
          stop.current();
        }, SETTLED_MS);
      });
      stop.current = () => {
        clearTimeout(settled);
        keys.remove();
      };
      again();
    },
  };
}

export type ListScroll = ReturnType<typeof useListScroll>;
