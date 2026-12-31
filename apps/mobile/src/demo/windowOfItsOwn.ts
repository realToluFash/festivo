import { type Ref, type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, type ScrollViewInstance, type ScrollViewProps } from 'react-native';

import { useFocusedFieldInSight } from '../components/focusedFieldInSight.ts';
import { SETTLED_MS, useBodyScreenScroll, useFocusOnAnswer } from '../components/Screen.tsx';
import type { ScreenReaderTarget } from '../components/screenReaderFocus.ts';
import { useUnnamedWindow } from '../components/Sheet.tsx';
import type { TextHandle } from '../components/Text.tsx';

const ANDROID = Platform.OS === 'android';

export type WindowBody = ScrollViewProps & { ref: Ref<ScrollViewInstance> };

/** The title takes screen reader focus once the window is up, unless something already covers the page (sc-11032). */
export function useTitleTakesFocus({
  title,
  heading,
  onScreen,
  covered,
  arriving,
}: {
  title: string;
  heading: RefObject<TextHandle | null>;
  onScreen: boolean;
  covered: boolean;
  /** How long the window takes to arrive, which TalkBack waits for. */
  arriving: number;
}) {
  const asked = useRef(covered);
  const hidden = useUnnamedWindow(ANDROID, onScreen, title, arriving);

  useEffect(() => {
    asked.current = covered;
  });

  const target = useMemo<RefObject<ScreenReaderTarget | null>>(
    () => ({
      get current() {
        return asked.current ? null : heading.current;
      },
    }),
    [heading],
  );
  const { shown: read } = useFocusOnAnswer(
    onScreen && !hidden ? title : undefined,
    target,
    ANDROID ? 0 : SETTLED_MS,
  );

  return { read, hidden };
}

/** FocusedScreen's own scroll, for a demo that stands up a window of its own. Each time `toTop` changes, it goes back to its top, or to what `topAt` says stands for it. */
export function useWindowBody(toTop: number, reduced: boolean, topAt?: RefObject<number>) {
  const ref = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const origin = useRef(0);
  const scroll = useBodyScreenScroll(ref, offset, origin);
  const field = useFocusedFieldInSight(ref, offset, origin, scroll.answeringNow);
  const { hold } = field;
  const went = useRef(toTop);
  const [body] = useState<WindowBody>(() => ({
    ref,
    scrollEventThrottle: 16,
    onLayout: () => {
      field.resized();
      scroll.resized.forEach((follow) => follow());
    },
    onScroll: (event) => {
      offset.current = event.nativeEvent.contentOffset.y;
      field.scrolled();
      scroll.scrolled.forEach((landed) => landed(offset.current));
    },
    onTouchStart: () => field.touched(true),
    onTouchEnd: () => field.touched(false),
    onTouchCancel: () => field.touched(false),
    onScrollBeginDrag: () => field.dragged(true),
    onScrollEndDrag: () => field.dragged(false),
    onMomentumScrollBegin: () => field.glided(true),
    onMomentumScrollEnd: () => field.glided(false),
  }));

  useEffect(() => {
    if (toTop === went.current) return;
    went.current = toTop;
    hold();
    ref.current?.scrollTo({ y: topAt?.current ?? 0, animated: !reduced });
  }, [toTop, reduced, hold, topAt]);

  return { origin, body, scroll };
}
