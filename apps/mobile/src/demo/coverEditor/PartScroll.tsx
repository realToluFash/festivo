import {
  type ReactNode,
  type RefObject,
  createRef,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { type HostInstance, ScrollView, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SETTLED_MS } from '../../components/intoView.ts';
import { ScreenScroll } from '../../components/Screen.tsx';
import { useReducedMotion } from '../../reducedMotion.ts';
import { useTextScale } from '../overviewStages/StageMarks.tsx';
import { FADE, FootFade, LOOK, NOTICE_ROW } from './CoverEditorKit.tsx';
import { type Span, bringsWarning, warningRest } from './coverEditorRules.ts';
import type { PartBody } from './PartWindow.tsx';

const UNDER = 24;

/** The places on the part its scroll is brought to. */
export interface PartSight {
  preview: RefObject<ViewInstance | null>;
  mark: RefObject<ViewInstance | null>;
  sentence: RefObject<ViewInstance | null>;
}

export function partSight(): PartSight {
  return {
    preview: createRef<ViewInstance>(),
    mark: createRef<ViewInstance>(),
    sentence: createRef<ViewInstance>(),
  };
}

function spanOf(place: ViewInstance | null, content: HostInstance): Promise<Span | null> {
  return new Promise((found) => {
    if (place == null) return found(null);
    place.measureLayout(
      content,
      (_x, y, _w, height) => found({ top: y, foot: y + height }),
      () => found(null),
    );
  });
}

function startsAtTop(offset: RefObject<number>) {
  offset.current = 0;
}

/** The part's own scroller on the boards' page colour. While `atEnd` it rests at its end, as boards 13, 22 and 27 are drawn. Each new `warning` brings it to Not saved yet and the sentence's first two lines, and `broughtRef` keeps the last one that did. */
export function PartScroll({
  phone,
  atEnd,
  warning,
  broughtRef,
  failed,
  noticed,
  sight,
  body,
  children,
}: {
  phone: boolean;
  atEnd: boolean;
  warning: string | null;
  broughtRef: RefObject<string | null>;
  failed: boolean;
  /** Counts the saves that failed: each takes the page to its top, and ends any move to the sentence. */
  noticed: number;
  sight: PartSight;
  body: PartBody;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const screen = useContext(ScreenScroll);
  const reduced = useReducedMotion();
  const scale = useTextScale();
  const foot = phone ? insets.bottom : 0;
  // Reduce Motion is known only a moment after the page mounts, so a move under way reads these here: as dependencies they would cut it short.
  const latest = useRef({ reduced, scale, foot, failed, atEnd });
  const sizes = useRef({ box: 0, content: 0 });
  const owed = useRef<{ glides: boolean; to: number | null } | null>(null);
  const open = useRef(false);
  const flashing = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [end, setEnd] = useState(0);
  const [more, setMore] = useState(false);

  useLayoutEffect(() => {
    latest.current = { reduced, scale, foot, failed, atEnd };
  });

  useLayoutEffect(() => {
    owed.current = null;
  }, [noticed]);

  // The focused screen's offset outlives this scroller, which a tablet rebuilds at its top as Crop photo closes.
  useLayoutEffect(() => {
    if (screen != null) startsAtTop(screen.offset);
  }, [screen]);

  const look = useCallback(() => {
    const { box, content } = sizes.current;
    setMore(box > 0 && content - box - (screen?.offset.current ?? 0) > foot + UNDER);
  }, [screen, foot]);

  const flash = useCallback(() => {
    clearTimeout(flashing.current);
    if (screen == null) return;
    flashing.current = setTimeout(() => {
      const { box, content } = sizes.current;
      if (content > box) screen.ref.current?.flashScrollIndicators();
    }, SETTLED_MS);
  }, [screen]);

  const bring = useCallback(
    async (settled: boolean) => {
      const view = screen?.ref.current;
      const within = view?.getInnerViewRef();
      if (screen == null || view == null || within == null || owed.current == null) return;
      const [preview, mark, words] = await Promise.all([
        spanOf(sight.preview.current, within),
        spanOf(sight.mark.current, within),
        spanOf(sight.sentence.current, within),
      ]);
      const { box, content } = sizes.current;
      const { reduced, scale, foot } = latest.current;
      const owes = owed.current;
      if (owes == null || preview == null || mark == null || words == null || box === 0) return;
      const most = Math.max(0, content - box);
      const to = warningRest(
        {
          preview,
          mark,
          lines: { top: words.top, foot: Math.min(words.foot, words.top + 2 * NOTICE_ROW * scale) },
        },
        { offset: Math.min(screen.offset.current, most), room: box - Math.max(FADE, foot), most },
      );
      if (settled) owed.current = null;
      if (to == null || (to === owes.to && !settled)) return;
      owes.to = to;
      view.scrollTo({ y: to, animated: owes.glides && !reduced && !screen.jumps.current });
    },
    [screen, sight],
  );

  useEffect(() => {
    if (screen == null) return;
    screen.scrolled.add(look);

    return () => {
      screen.scrolled.delete(look);
    };
  }, [screen, look]);

  useEffect(() => () => clearTimeout(flashing.current), []);

  useEffect(() => {
    const { failed, atEnd } = latest.current;
    const glides = open.current;
    open.current = true;
    const brings = bringsWarning(warning, { brought: broughtRef.current, opens: !glides, failed });
    broughtRef.current = warning;
    if (warning == null) owed.current = null;
    if (!brings || (!glides && atEnd)) return;
    owed.current = { glides, to: null };
    void bring(false);
    flash();
    const settles = setTimeout(() => void bring(true), SETTLED_MS);

    return () => clearTimeout(settles);
  }, [warning, broughtRef, bring, flash]);

  const measured = (part: Partial<{ box: number; content: number }>) => {
    const before = sizes.current;
    sizes.current = { ...before, ...part };
    const { box, content } = sizes.current;
    if (atEnd && box > 0) setEnd(Math.max(0, content - box));
    if (content > before.content) flash();
    look();
    void bring(false);
  };

  return (
    <View
      style={[styles.page, phone ? styles.fill : styles.sheetFill, { marginBottom: -foot }]}
      onLayout={(event) => measured({ box: event.nativeEvent.layout.height })}
      onTouchStart={() => {
        owed.current = null;
      }}
    >
      <ScrollView
        {...body}
        style={styles.scroll}
        contentContainerStyle={[styles.body, { paddingBottom: UNDER + foot }]}
        contentOffset={{ x: 0, y: end }}
        onContentSizeChange={(_, height) => measured({ content: height })}
        keyboardShouldPersistTaps="handled"
        testID="demo.coverEditor.part.scroll"
      >
        {children}
      </ScrollView>
      {more && <FootFade testID="demo.coverEditor.part.more" />}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  sheetFill: { flexShrink: 1, minHeight: 0 },
  page: { backgroundColor: LOOK.page },
  scroll: { flexGrow: 1, flexShrink: 1 },
  body: { gap: 16, paddingTop: 8, paddingHorizontal: 20 },
});
