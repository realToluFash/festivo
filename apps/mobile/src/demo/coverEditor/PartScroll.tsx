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
import {
  type HostInstance,
  ScrollView,
  StyleSheet,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SETTLED_MS } from '../../components/intoView.ts';
import { ScreenScroll } from '../../components/Screen.tsx';
import { useReducedMotion } from '../../reducedMotion.ts';
import { useStacked, useTextScale } from '../overviewStages/StageMarks.tsx';
import type { WindowBody } from '../windowOfItsOwn.ts';
import {
  FADE,
  FootFade,
  LOOK,
  NOTICE_PAD,
  NOTICE_ROW,
  type Sizes,
  useBarFlash,
} from './CoverEditorKit.tsx';
import { type Span, bringsWarning, warningKept, warningRest } from './coverEditorRules.ts';

const OVER = 8;
const UNDER = 24;

/** The places on the part its scroll is brought to. */
export interface PartSight {
  preview: RefObject<ViewInstance | null>;
  mark: RefObject<ViewInstance | null>;
  sentence: RefObject<ViewInstance | null>;
  /** How far down the sentence the words a host must read end, once a notice at the accessibility sizes is laid out. */
  needed: RefObject<number | null>;
}

export function partSight(): PartSight {
  return {
    preview: createRef<ViewInstance>(),
    mark: createRef<ViewInstance>(),
    sentence: createRef<ViewInstance>(),
    needed: { current: null },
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

/** The part's own scroller on the boards' page colour. While `atEnd` it rests at its end, as boards 13, 22 and 27 are drawn. Each new `warning` brings it to Not saved yet and the sentence's first two lines, or at the accessibility sizes to as much of the warning as there is room for, and `broughtRef` keeps the last one that did. */
export function PartScroll({
  phone,
  atEnd,
  warning,
  broughtRef,
  failed,
  noticed,
  topAt,
  onNameGoes,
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
  /** Where the title stands, for a page that opens on a save that failed, unless it opens at its end. */
  topAt: RefObject<number>;
  /** Whether the event's name, over a title that stands on the page, starts above what is in view. */
  onNameGoes?: ((gone: boolean) => void) | undefined;
  sight: PartSight;
  body: WindowBody;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const screen = useContext(ScreenScroll);
  const reduced = useReducedMotion();
  const scale = useTextScale();
  const stacked = useStacked();
  const foot = phone ? insets.bottom : 0;
  const { width } = useWindowDimensions();
  // Reduce Motion is known only a moment after the page mounts, so a move under way reads these here: as dependencies they would cut it short.
  const latest = useRef({ reduced, scale, stacked, foot, failed, atEnd });
  const sizes = useRef<Sizes>({ box: 0, content: 0 });
  const { flash, measured: resized } = useBarFlash(screen?.ref, sizes);
  const owed = useRef<{ glides: boolean; to: number | null; keeps?: true } | null>(null);
  const open = useRef(false);
  const inView = useRef(false);
  const rests = useRef<ReturnType<typeof setTimeout>>(undefined);
  const turnedAt = useRef(width);
  const [end, setEnd] = useState(0);
  const [more, setMore] = useState(false);

  useLayoutEffect(() => {
    latest.current = { reduced, scale, stacked, foot, failed, atEnd };
  });

  useLayoutEffect(() => {
    owed.current = null;
  }, [noticed]);

  // The focused screen's offset outlives this scroller, which a tablet rebuilds at its top as Crop photo closes.
  useLayoutEffect(() => {
    if (screen != null) startsAtTop(screen.offset);
  }, [screen]);

  useEffect(() => {
    if (!latest.current.failed || latest.current.atEnd) return undefined;
    const opens = setTimeout(() => {
      if (topAt.current > 0) screen?.ref.current?.scrollTo({ y: topAt.current, animated: false });
    }, SETTLED_MS);

    return () => clearTimeout(opens);
  }, [screen, topAt]);

  const look = useCallback(() => {
    const { box, content } = sizes.current;
    setMore(box > 0 && content - box - (screen?.offset.current ?? 0) > foot + UNDER);
    onNameGoes?.(topAt.current > 0 && (screen?.offset.current ?? 0) > OVER);
  }, [screen, foot, topAt, onNameGoes]);

  /** Where the warning stands on the page, and what of the page is in view. */
  const read = useCallback(async () => {
    const within = screen?.ref.current?.getInnerViewRef();
    if (screen == null || within == null) return null;
    const [preview, mark, words] = await Promise.all([
      spanOf(sight.preview.current, within),
      spanOf(sight.mark.current, within),
      spanOf(sight.sentence.current, within),
    ]);
    const { box, content } = sizes.current;
    const { scale, stacked, foot } = latest.current;
    if (preview == null || mark == null || words == null || box === 0) return null;
    const needed = sight.needed.current;
    const most = Math.max(0, content - box);

    return {
      at: {
        preview,
        mark,
        lines: stacked
          ? { top: words.top - NOTICE_PAD, foot: words.foot + NOTICE_PAD }
          : { top: words.top, foot: Math.min(words.foot, words.top + 2 * NOTICE_ROW * scale) },
        needsTo: needed == null ? undefined : words.top + needed,
      },
      view: {
        offset: Math.min(screen.offset.current, most),
        room: box - Math.max(FADE, foot),
        most,
        leads: stacked,
      },
    };
  }, [screen, sight]);

  const comesToRest = useCallback(() => {
    clearTimeout(rests.current);
    rests.current = setTimeout(() => {
      void read().then((found) => {
        inView.current = found != null && warningKept(found.at, found.view) == null;
      });
    }, SETTLED_MS);
  }, [read]);
  useEffect(() => () => clearTimeout(rests.current), []);

  const bring = useCallback(
    async (settled: boolean) => {
      if (owed.current == null) return;
      const found = await read();
      const view = screen?.ref.current;
      const owes = owed.current;
      if (found == null || owes == null || screen == null || view == null) return;
      const { reduced, stacked } = latest.current;
      // Not laid out yet: the page may be right where it is, so it waits for the settled look.
      if (stacked && found.at.needsTo == null && !settled) return;
      const to = (owes.keeps ? warningKept : warningRest)(found.at, found.view);
      if (settled) owed.current = null;
      if (to == null || (to === owes.to && !settled)) return;
      owes.to = to;
      view.scrollTo({ y: to, animated: owes.glides && !reduced && !screen.jumps.current });
    },
    [screen, read],
  );

  useEffect(() => {
    if (screen == null) return;
    screen.scrolled.add(look);
    screen.scrolled.add(comesToRest);

    return () => {
      screen.scrolled.delete(look);
      screen.scrolled.delete(comesToRest);
    };
  }, [screen, look, comesToRest]);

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

  // Said once as it came; a turn only brings its words back, and leaves a failed save its place at the top.
  useEffect(() => {
    if (turnedAt.current === width) return undefined;
    turnedAt.current = width;
    clearTimeout(rests.current);
    const errorLeads = latest.current.failed && (screen?.offset.current ?? 0) <= topAt.current;
    if (!inView.current || errorLeads) return undefined;
    owed.current = { glides: false, to: null, keeps: true };
    void bring(false);
    const settles = setTimeout(() => {
      void bring(true).then(comesToRest);
    }, SETTLED_MS);

    return () => clearTimeout(settles);
  }, [width, screen, topAt, bring, comesToRest]);

  const measured = (part: Partial<Sizes>) => {
    resized(part);
    const { box, content } = sizes.current;
    if (atEnd && box > 0) setEnd(Math.max(0, content - box));
    look();
    comesToRest();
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
  body: { gap: 16, paddingTop: OVER, paddingHorizontal: 20 },
});
